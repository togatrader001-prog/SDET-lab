import test from 'node:test'
import assert from 'node:assert/strict'
import {savedProgress} from '../src/progress.js'

test('export preserves exact saved strings across lessons and excludes other apps',()=>{
 const ids=['01-checkout','02-worker','03-vitest','04-price-range','05-stubs']
 const entries={'sdet-course-v1:last':'4-2','sdet-course-v1:notes0':'line 1\n✓',
  'sdet-course-v1:response4':'','sdet-course-v1:1-0':'0','sdet-course-v1:2-1':'1',
  'sdet-course-v1:3-2':'1','sdet-lab:1:01-checkout':'["test","source","notes","10101"]',
  'sdet-lab:1:05-stubs':'incomplete draft'}
 const store=new Map(Object.entries({...entries,'sdet-trail-v1':'separate',
  'sdet-course-v1:unknown':'skip','sdet-lab:1:unknown':'skip',other:'skip'}))
 const data=savedProgress({getItem:k=>store.get(k)??null},ids)
 assert.deepEqual(JSON.parse(JSON.stringify(data)),{format:'sdet-lab',version:1,lessonIds:ids,entries})
})

test('a read error aborts export instead of returning a partial backup',()=>{
 const storage={getItem:key=>{
  if(key==='sdet-course-v1:notes0')throw Error('blocked')
  return '0-1'
 }}
 assert.throws(()=>savedProgress(storage,['01-checkout']),/blocked/)
})
