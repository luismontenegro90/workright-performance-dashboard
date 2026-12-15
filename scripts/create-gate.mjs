// Pipe one line from a password manager. Redirect output to private storage.
import {pbkdf2Sync,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
if(process.stdin.isTTY||process.stdout.isTTY)throw Error('Use private input and output streams.');
const password=readFileSync(0,'utf8').replace(/\r?\n$/,'');
if(password.length<16||password.length>256||/[\r\n]/.test(password))throw Error('Use a single password of 16–256 characters.');
const salt=randomBytes(16).toString('hex');
process.stdout.write(JSON.stringify({salt,hash:pbkdf2Sync(password,salt,600000,32,'sha256').toString('hex'),key:randomBytes(32).toString('hex')}));
