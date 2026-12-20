#!/usr/bin/env bash
# Build the same LGPL source for the native architecture of each runner.
set -euo pipefail
root="$PWD"
tauri="$root/apps/desktop/src-tauri"
stage="$tauri/runtime"
mkdir -p "$stage" "$tauri/binaries"
work="$(mktemp -d)"
cd "$work"
version=8.1.4
archive="ffmpeg-$version.tar.xz"
curl -fLsS --retry 3 "https://ffmpeg.org/releases/$archive" -o "$archive"
checksum=(shasum -a 256)
if [[ $(uname) != Darwin ]]; then checksum=(sha256sum); fi
echo "8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac  $archive" | "${checksum[@]}" -c -
tar xf "$archive"
cd "ffmpeg-$version"
prefix="$work/build"
if [[ "$(uname)" == Darwin ]]; then
  platform=(--enable-videotoolbox --enable-pthreads --extra-ldflags=-Wl,-headerpad_max_install_names)
  codec=h264_videotoolbox
  exe=ffmpeg
else
  # mfenc.c uses the D3D11 device context even for software input.
  platform=(--enable-mediafoundation --enable-d3d11va --cc=clang --cxx=clang++ --ar=llvm-ar --nm=llvm-nm --ranlib=llvm-ranlib --strip=llvm-strip --windres=llvm-windres)
  codec=h264_mf
  exe=ffmpeg.exe
fi
# Explicitly select external libraries. Only local file and pipe protocols.
./configure --prefix="$prefix" --enable-shared --disable-static --disable-gpl \
  --disable-nonfree --disable-libopenh264 --disable-libx264 --disable-autodetect \
  --enable-libass --enable-zlib --disable-debug --disable-doc --disable-ffplay --disable-ffprobe \
  --disable-network --disable-protocols --enable-protocol=file,pipe \
  --disable-encoders --enable-encoder="$codec,aac,png,pcm_f32le,wrapped_avframe" \
  --disable-muxers --enable-muxer=mp4,image2pipe,pcm_f32le,null \
  --disable-devices --enable-indev=lavfi \
  --disable-filters --enable-filter=ass,aresample,aformat,anull,null,format,scale,pad,crop,setsar,settb,setpts,asetpts,select,aselect,color,trim,atrim,fps,transpose,hflip,vflip \
  "${platform[@]}" || { tail -100 ffbuild/config.log; exit 1; }
make -j4 > "$work/make.log" || { tail -60 "$work/make.log"; exit 1; }
make install > "$work/install.log"
cp COPYING.LGPLv2.1 "$stage/FFmpeg-LGPL.txt"
cp "$work/$archive" "$stage/"
cp "$root/scripts/build-media.sh" "$stage/"
cp "$prefix/bin/$exe" "$tauri/binaries/$exe"
cd "$tauri/binaries"
if [[ "$exe" == ffmpeg.exe ]]; then
  # Only ship DLLs in the import graph, never the build toolchain.
  collect() {
    local dll file package
    while read -r dll; do
      [[ -n "$dll" && ! -e "$stage/$dll" ]] || continue
      file="$prefix/bin/$dll"
      if [[ ! -f "$file" ]]; then
        file="$MINGW_PREFIX/bin/$dll"
        [[ -f "$file" ]] || continue
        package="$(pacman -Qqo "$file")"
        pacman -Qi "$package" >> "$stage/packages.txt"
        if [[ -d "$MINGW_PREFIX/share/licenses/$package" ]]; then
          cp -R "$MINGW_PREFIX/share/licenses/$package" "$stage/$package"
        fi
      fi
      cp "$file" "$stage/$dll"
      collect "$file"
    done < <(llvm-objdump -p "$1" | awk '/DLL Name:/ {print $3}' | tr -d '\r')
  }
  collect "$exe"
  test -n "$(find "$stage" -iname 'avcodec*.dll' -print -quit)"
  export PATH="$stage:/usr/bin"
  triple=x86_64-pc-windows-msvc
else
  triple="$(rustc -vV | sed -n 's/^host: //p')"
  dylibbundler -b -x "$exe" -d "$stage" -p '@executable_path/../Resources/runtime/'
  for file in "$stage"/*.dylib; do
    codesign --force --sign - "$file"
    otool -L "$file" >> "$stage/packages.txt"
  done
  codesign --force --sign - "$exe"
  # Reproduce the final .app layout for the smoke test.
  mkdir -p ../Resources
  ln -s "$stage" ../Resources/runtime
  # Collect notices only for the libraries actually shipped in the app.
  for formula in libass freetype fribidi glib graphite2 harfbuzz gettext pcre2 libpng libunibreak brotli; do
    cellar="$(brew --prefix "$formula")"
    if [[ -d "$cellar" ]]; then
      brew list --versions "$formula" >> "$stage/packages.txt"
      mkdir -p "$stage/licenses/$formula"
      for license in "$cellar"/COPYING* "$cellar"/LICENSE* "$cellar"/NOTICE*; do
        if [[ -f "$license" ]]; then cp "$license" "$stage/licenses/$formula/"; fi
      done
    fi
  done
fi
"./$exe" -version > "$stage/ffmpeg-version.txt"
grep -q -- '--enable-shared' "$stage/ffmpeg-version.txt"
if grep -Eq -- '--enable-(gpl|nonfree|libx264|libopenh264)' "$stage/ffmpeg-version.txt"; then exit 1; fi
"./$exe" -hide_banner -encoders > encoders.txt
grep -w "$codec" encoders.txt
"./$exe" -hide_banner -filters > filters.txt
grep -w ass filters.txt
grep -w crop filters.txt
grep -w aselect filters.txt
"./$exe" -hide_banner -muxers > muxers.txt
grep -w f32le muxers.txt
"./$exe" -v error -f lavfi -i 'color=black@0:s=320x240,format=rgba' -frames:v 1 -c:v png -f image2pipe pipe:1 > frame.png
test -s frame.png
mv "$exe" "ffmpeg-$triple${exe#ffmpeg}"
printf '{"bundle":{"externalBin":["binaries/ffmpeg"],"resources":{"runtime/":"%s"}}}\n' \
  "$(if [[ "$exe" == ffmpeg.exe ]]; then echo './'; else echo 'runtime/'; fi)" > ../media.conf.json
