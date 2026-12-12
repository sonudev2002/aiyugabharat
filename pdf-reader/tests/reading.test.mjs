import assert from 'node:assert/strict'
import {clampZoom} from '../reading.js'
assert.deepEqual([.01,1,30].map(clampZoom),[.25,1,16])
console.log('Zoom bounds passed')
