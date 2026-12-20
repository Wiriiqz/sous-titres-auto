import test from 'node:test'
import assert from 'node:assert/strict'
import {parseProject, presets} from '../apps/desktop/src/lib/project.ts'

test('les cinq styles survivent au cycle .stproj',()=>{
  assert.equal(Object.keys(presets).length,5)
  for(const style of Object.values(presets)){
    const project={version:1,path:'/Films/été.mp4',style,segments:[{id:'a',text:'Ça va ?',start:1,end:3}]}
    assert.deepEqual(parseProject(JSON.stringify(project)),project)
    assert.throws(()=>parseProject(JSON.stringify({...project,version:2})))
    assert.throws(()=>parseProject(JSON.stringify({...project,style:{...style,fontFamily:'x\n[Events]'}})))
  }
})
