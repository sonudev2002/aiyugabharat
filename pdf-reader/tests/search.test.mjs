import assert from 'node:assert/strict'
import {matches} from '../navigation.js'
assert.deepEqual(matches('one ONE bones','one',false,true),[0,4])
assert.deepEqual(matches('a+b ab','a+b',true,false),[0])
console.log('Search case, boundaries and escaping passed')
