//! Transcription hors ligne avec whisper.cpp (via whisper-rs).
//! Produit des mots horodatés (en secondes), au format attendu par `@app/subtitle-core`.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::error::{AppError, AppResult};
use crate::{ffmpeg, models};

#[derive(Default)]
pub struct TranscribeState {
    cancel: Arc<AtomicBool>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Word {
    pub text: String,
    pub start: f64,
    pub end: f64,
    pub confidence: f32,
}

#[derive(Serialize, Clone, Debug)]
pub struct RawSegment {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Transcription {
    pub language: String,
    pub duration: f64,
    pub words: Vec<Word>,
    pub segments: Vec<RawSegment>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    /// "audio" | "model" | "transcribe"
    stage: &'static str,
    percent: i32,
}

/// Jeton brut issu de Whisper : octets (un caractère accentué peut être coupé
/// entre deux jetons), temps en centisecondes et probabilité.
pub struct RawToken {
    pub bytes: Vec<u8>,
    pub t0: i64,
    pub t1: i64,
    pub p: f32,
}

/// Regroupe les jetons en mots : un jeton qui commence par une espace ouvre un nouveau mot,
/// les autres (suites de mots, ponctuation) sont collés au mot précédent.
pub fn tokens_to_words(tokens: &[RawToken]) -> Vec<Word> {
    struct Acc {
        bytes: Vec<u8>,
        t0: i64,
        t1: i64,
        p_sum: f32,
        n: u32,
    }
    fn flush(acc: Option<Acc>, out: &mut Vec<Word>) {
        if let Some(a) = acc {
            let text = String::from_utf8_lossy(&a.bytes).trim().to_string();
            if !text.is_empty() {
                out.push(Word {
                    text,
                    start: a.t0 as f64 / 100.0,
                    end: a.t1.max(a.t0) as f64 / 100.0,
                    confidence: a.p_sum / a.n as f32,
                });
            }
        }
    }

    let mut out = Vec::new();
    let mut cur: Option<Acc> = None;
    for t in tokens {
        if t.bytes.is_empty() {
            continue;
        }
        let starts_word = t.bytes[0] == b' ';
        match cur.as_mut() {
            Some(a) if !starts_word => {
                a.bytes.extend_from_slice(&t.bytes);
                a.t1 = t.t1;
                a.p_sum += t.p;
                a.n += 1;
            }
            _ => {
                flush(cur.take(), &mut out);
                cur = Some(Acc {
                    bytes: t.bytes.clone(),
                    t0: t.t0,
                    t1: t.t1,
                    p_sum: t.p,
                    n: 1,
                });
            }
        }
    }
    flush(cur, &mut out);

    // Garantit des temps croissants (Whisper renvoie parfois de petits chevauchements).
    for i in 1..out.len() {
        if out[i].start < out[i - 1].end {
            out[i].start = out[i - 1].end;
            if out[i].end < out[i].start {
                out[i].end = out[i].start;
            }
        }
    }
    out
}

/// Cœur de la transcription, indépendant de Tauri (testable seul).
fn transcribe_audio(
    ctx: &WhisperContext,
    audio: &[f32],
    language: Option<&str>,
    on_progress: impl FnMut(i32) + 'static,
    cancel: Arc<AtomicBool>,
) -> AppResult<(String, Vec<Word>, Vec<RawSegment>)> {
    crate::diagnostic::record("Transcription | initialisation du moteur Whisper");
    let mut state = ctx.create_state()?;

    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .min(8);
    params.set_n_threads(threads as i32);
    params.set_language(Some(language.unwrap_or("auto")));
    params.set_token_timestamps(true);
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_progress_callback_safe(on_progress);
    // whisper-rs 0.16 interprète le double Box du callback d'arrêt comme la
    // fermeture elle-même. Passer directement le drapeau atomique à whisper.cpp.
    unsafe extern "C" fn aborted(data: *mut std::ffi::c_void) -> bool {
        unsafe { &*data.cast::<AtomicBool>() }.load(Ordering::Relaxed)
    }
    // SAFETY: cancel reste vivant jusqu'au retour synchrone de full. Le
    // callback ne conserve pas le pointeur et ne fait qu'une lecture atomique.
    unsafe {
        params.set_abort_callback_user_data(Arc::as_ptr(&cancel).cast_mut().cast());
        params.set_abort_callback(Some(aborted));
    }

    crate::diagnostic::record("Transcription | exécution de whisper.cpp");
    let result = state.full(params, audio);
    if cancel.load(Ordering::Relaxed) {
        return Err(AppError::Cancelled);
    }
    result?;

    crate::diagnostic::record("Transcription | regroupement des mots");
    let eot = ctx.token_eot();
    let mut tokens = Vec::new();
    let mut segments = Vec::new();
    for seg in state.as_iter() {
        segments.push(RawSegment {
            start: seg.start_timestamp() as f64 / 100.0,
            end: seg.end_timestamp() as f64 / 100.0,
            text: seg
                .to_str_lossy()
                .map(|s| s.trim().to_string())
                .unwrap_or_default(),
        });
        for i in 0..seg.n_tokens() {
            let Some(tok) = seg.get_token(i) else {
                continue;
            };
            // Les jetons spéciaux ([_BEG_], horodatages, fin de texte...) ont un id >= EOT.
            if tok.token_id() >= eot {
                continue;
            }
            let data = tok.token_data();
            tokens.push(RawToken {
                bytes: tok.to_bytes().map(|b| b.to_vec()).unwrap_or_default(),
                t0: data.t0,
                t1: data.t1,
                p: data.p,
            });
        }
    }
    let language = whisper_rs::get_lang_str(state.full_lang_id_from_state())
        .unwrap_or("?")
        .to_string();
    Ok((language, tokens_to_words(&tokens), segments))
}

fn align_block(part: &mut [Word], raw: &mut [RawSegment], offset: f64, length: f64) {
    for w in part {
        w.start = offset + w.start.clamp(0.0, length);
        w.end = offset + w.end.clamp(0.0, length);
    }
    for seg in raw {
        seg.start = offset + seg.start.clamp(0.0, length);
        seg.end = offset + seg.end.clamp(0.0, length);
    }
}

fn run(
    app: &AppHandle,
    video_path: &str,
    model_id: &str,
    language: Option<&str>,
    cancel: Arc<AtomicBool>,
) -> AppResult<Transcription> {
    let emit = |stage: &'static str, percent: i32| {
        let _ = app.emit("transcribe-progress", Progress { stage, percent });
    };

    crate::diagnostic::record("Transcription | vérification du modèle local");
    let model = models::model_path(app, model_id)?;
    if !model.is_file() {
        return Err(AppError::msg("Le modèle n'est pas encore téléchargé."));
    }

    emit("audio", 0);
    let mut context = None;
    let mut words = Vec::new();
    let mut segments = Vec::new();
    let mut offset = 0.0;
    let mut detected = String::new();
    let duration = ffmpeg::stream_audio(video_path, &cancel, |audio| {
        if context.is_none() {
            crate::diagnostic::record("Transcription | chargement du modèle Whisper");
            emit("model", 0);
            context = Some(WhisperContext::new_with_params(
                model
                    .to_str()
                    .ok_or_else(|| AppError::msg("Chemin du modèle invalide."))?,
                WhisperContextParameters::default(),
            )?);
        }
        let ctx = context
            .as_ref()
            .ok_or_else(|| AppError::msg("Modèle indisponible."))?;
        crate::diagnostic::record(&format!(
            "Transcription | inférence Whisper à {offset:.2} s"
        ));
        let progress_app = app.clone();
        let (lang, mut part, mut raw) = transcribe_audio(
            ctx,
            audio,
            language,
            move |percent| {
                let _ = progress_app.emit(
                    "transcribe-progress",
                    Progress {
                        stage: "transcribe",
                        percent,
                    },
                );
            },
            cancel.clone(),
        )?;
        if detected.is_empty() {
            detected = lang;
        }
        let length = audio.len() as f64 / ffmpeg::SAMPLE_RATE as f64;
        crate::diagnostic::record("Transcription | alignement des horodatages du bloc");
        align_block(&mut part, &mut raw, offset, length);
        words.extend(part);
        segments.extend(raw);
        offset += length;
        Ok(())
    })?;
    let language = detected;
    crate::diagnostic::record("Transcription | terminée");
    emit("transcribe", 100);

    Ok(Transcription {
        language,
        duration,
        words,
        segments,
    })
}

/// Lance la transcription d'une vidéo. Émet l'événement `transcribe-progress`.
#[tauri::command]
pub async fn transcribe(
    app: AppHandle,
    state: State<'_, TranscribeState>,
    video_path: String,
    model: String,
    language: Option<String>,
) -> AppResult<Transcription> {
    if !crate::diagnostic::can_transcribe() {
        return Err(AppError::msg(
            "Ce processeur Windows ne prend pas en charge AVX2. La transcription locale est désactivée.",
        ));
    }
    crate::diagnostic::media("Transcription | début", &video_path);
    state.cancel.store(false, Ordering::Relaxed);
    let cancel = state.cancel.clone();
    tauri::async_runtime::spawn_blocking(move || {
        run(&app, &video_path, &model, language.as_deref(), cancel)
    })
    .await
    .map_err(|_| {
        AppError::msg("La transcription a été interrompue. Réessaie avec un modèle plus petit.")
    })?
}

#[tauri::command]
pub fn cancel_transcription(state: State<'_, TranscribeState>) {
    crate::diagnostic::record("Transcription | annulation demandée");
    state.cancel.store(true, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tok(s: &[u8], t0: i64, t1: i64) -> RawToken {
        RawToken {
            bytes: s.to_vec(),
            t0,
            t1,
            p: 0.9,
        }
    }

    #[test]
    fn groups_tokens_into_words() {
        let words = tokens_to_words(&[
            tok(b" Bon", 0, 30),
            tok(b"jour", 30, 50),
            tok(b",", 50, 52),
            tok(b" tout", 60, 80),
            tok(b" le", 80, 90),
            tok(b" monde", 90, 130),
        ]);
        let texts: Vec<_> = words.iter().map(|w| w.text.as_str()).collect();
        assert_eq!(texts, ["Bonjour,", "tout", "le", "monde"]);
        assert_eq!(words[0].start, 0.0);
        assert_eq!(words[0].end, 0.52);
        assert_eq!(words[3].end, 1.3);
    }

    #[test]
    fn rebuilds_accents_split_across_tokens() {
        // « é » = 0xC3 0xA9, coupé en deux jetons.
        let words = tokens_to_words(&[tok(b" caf\xC3", 0, 20), tok(b"\xA9", 20, 30)]);
        assert_eq!(words[0].text, "café");
    }

    #[test]
    fn keeps_times_increasing() {
        let words = tokens_to_words(&[tok(b" a", 0, 50), tok(b" b", 40, 45)]);
        assert!(words[1].start >= words[0].end);
        assert!(words[1].end >= words[1].start);
    }

    /// Test de bout en bout avec un vrai modèle (ignoré par défaut) :
    /// WHISPER_TEST_MODEL=ggml-base.bin WHISPER_TEST_VIDEO=video.mp4 cargo test --lib -- --ignored --nocapture
    #[test]
    #[ignore]
    fn end_to_end_real_model() {
        let model = std::env::var("WHISPER_TEST_MODEL").expect("WHISPER_TEST_MODEL");
        let video = std::env::var("WHISPER_TEST_VIDEO").expect("WHISPER_TEST_VIDEO");
        let cancel = Arc::new(AtomicBool::new(false));
        let ctx =
            WhisperContext::new_with_params(&model, WhisperContextParameters::default()).unwrap();
        let video = std::path::absolute(video).unwrap();
        let mut count = 0;
        let mut offset = 0.0;
        let mut previous_word = 0.0;
        let mut previous_segment = 0.0;
        ffmpeg::stream_audio(video.to_str().unwrap(), &cancel, |audio| {
            let (lang, mut words, mut segments) =
                transcribe_audio(&ctx, audio, None, |_| {}, cancel.clone())?;
            let length = audio.len() as f64 / ffmpeg::SAMPLE_RATE as f64;
            align_block(&mut words, &mut segments, offset, length);
            println!("Bloc {offset:.2} s, langue détectée : {lang}");
            for seg in segments {
                println!("[{:.2} – {:.2}] {}", seg.start, seg.end, seg.text);
                assert!(
                    seg.start >= previous_segment
                        && seg.start >= offset
                        && seg.end >= seg.start
                        && seg.end <= offset + length
                );
                previous_segment = seg.end;
            }
            for w in &words {
                println!("  {:.2} – {:.2} {}", w.start, w.end, w.text);
                assert!(
                    w.start >= previous_word
                        && w.start >= offset
                        && w.end >= w.start
                        && w.end <= offset + length
                );
                previous_word = w.end;
            }
            offset += length;
            count += words.len();
            Ok(())
        })
        .unwrap();
        assert!(count > 0);
    }

    #[test]
    fn empty_input() {
        assert!(tokens_to_words(&[]).is_empty());
    }
}
