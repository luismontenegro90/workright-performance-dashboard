// Pipe one line from a password manager. Redirect output to private storage.
import {deriveVerifier} from '../src/server/verifier.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
if(process.stdin.isTTY||process.stdout.isTTY)throw Error('Use private input and output streams.');
const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
if(password.length<16||password.length>256||/[\r\n]/.test(password))throw Error('Use a single password of 16–256 characters.');
const salt=randomBytes(16).toString('hex');
process.stdout.write(JSON.stringify({salt,version:2,hash:await deriveVerifier(password,salt,2),key:randomBytes(32).toString('hex')}));
