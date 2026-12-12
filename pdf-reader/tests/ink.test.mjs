import {smooth} from '../writing.js'
import assert from 'node:assert/strict'
assert.deepEqual(smooth([[0,0],[1,1],[2,0]],.5),[[0,0],[1,.5],[2,0]])
console.log('Ink smoothing endpoints passed')
