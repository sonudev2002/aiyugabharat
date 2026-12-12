import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {PDFDocument} from '../pdf-writer.js'
import {appendInk} from '../vector-ink.js'
import './offline.mjs'
const read=f=>fs.readFileSync(f,'utf8')
for(const file of fs.readdirSync('.').filter(f=>f.endsWith('.js')))execFileSync(process.execPath,['--check',file])
const html=read('index.html'),ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
assert.equal(ids.length,new Set(ids).size)
for(const id of ['viewer','desk','save','pen','marker','eraser','recent','pageOptions','dock'])assert(ids.includes(id))
for(const match of html.matchAll(/(?:href|src)="\.\/([^"]+)"/g))assert(read('sw.js').includes(match[1]))
const doc=await PDFDocument.create(),page=doc.addPage([600,800])
page.drawText('AYB test')
const original=await doc.save(),out=await PDFDocument.load(original)
const sheet=out.insertPage(0,[800,600])
appendInk(sheet,[{kind:'pen',weight:.005,color:'#0044ee',points:[[.1,.2],[.9,.5]]},{kind:'eraser',weight:.03,points:[[.5,.1],[.5,.5]]}],{width:800,height:600,convertToPdfPoint:(x,y)=>[x,600-y]},[0,0,800,600])
const check=await PDFDocument.load(await out.save())
assert.deepEqual(check.getPages().map(p=>p.getWidth()),[800,600])
assert(!read('reader.js').includes('embedJpg(await originalFile'))
console.log('PASS syntax, shell references, unique IDs, original + inserted PDF pages, ink serialization')
