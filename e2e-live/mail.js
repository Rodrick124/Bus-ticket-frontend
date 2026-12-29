// A mail server for tests: the backend sends its real emails here, and none leaves this computer.
import { createServer } from 'node:net';

const decodeQuoted = (text) => Buffer.from(
  text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
  'latin1',
).toString('utf8');

const decodeHeader = (value) => value.replace(/\?=\s+=\?/g, '?==?')
  .replace(/=\?utf-8\?([QB])\?(.*?)\?=/gi, (_, kind, text) => (kind.toUpperCase() === 'B'
    ? Buffer.from(text, 'base64').toString('utf8') : decodeQuoted(text.replaceAll('_', ' '))));

/** The headers and readable text of an email, with the names of its attachments. */
function parse(raw) {
  const [head] = raw.split('\r\n\r\n', 1);
  const headers = head.replace(/\r\n[ \t]+/g, ' ');
  const header = (name) => decodeHeader(new RegExp(`^${name}: (.*)$`, 'im').exec(headers)?.[1] ?? '');
  const texts = [];
  const files = [];
  for (const part of raw.split(/^--.*$/m)) {
    const [top, ...rest] = part.replace(/^\r\n/, '').split('\r\n\r\n');
    const file = /filename="?([^"\r\n;]+)/i.exec(top)?.[1];
    const body = rest.join('\r\n\r\n');
    if (file) files.push(file);
    else if (/content-transfer-encoding: base64/i.test(top)) texts.push(Buffer.from(body, 'base64').toString('utf8'));
    else texts.push(/quoted-printable/i.test(top) ? decodeQuoted(body) : body);
  }
  return { from: header('From'), to: header('To'), subject: header('Subject'), text: texts.join('\n'), files };
}

export async function startMail() {
  const messages = [];
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.setEncoding('latin1');
    let waiting = '';
    let inData = false;
    const say = (line) => socket.write(`${line}\r\n`);
    say('220 test');
    socket.on('data', (chunk) => {
      waiting += chunk;
      for (;;) {
        const end = inData ? '\r\n.\r\n' : '\r\n';
        const at = waiting.indexOf(end);
        if (at < 0) return;
        const text = waiting.slice(0, at);
        waiting = waiting.slice(at + end.length);
        if (inData) {
          messages.push(parse(Buffer.from(text.replace(/^\.\./gm, '.'), 'latin1').toString('utf8')));
          inData = false;
          say('250 kept');
        } else if (/^DATA/i.test(text)) {
          inData = true;
          say('354 go on');
        } else if (/^QUIT/i.test(text)) {
          say('221 bye');
          socket.end();
        } else say('250 ok');
      }
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return {
    port: server.address().port,
    messages,
    /** Waits for an email to this address whose subject matches. */
    async find(to, subject, wait = 15_000) {
      const until = Date.now() + wait;
      while (Date.now() < until) {
        const found = messages.findLast((mail) => mail.to.includes(to) && subject.test(mail.subject));
        if (found) return found;
        await new Promise((resolve) => { setTimeout(resolve, 100); });
      }
      const got = messages.map((mail) => `${mail.to}: ${mail.subject}`).join('\n');
      throw new Error(`No email to ${to} with ${subject}. Received:\n${got}`);
    },
    /** The link in such an email, as an address on the site. */
    async link(to, subject) {
      const { text } = await this.find(to, subject);
      const { pathname, search } = new URL(/https?:\/\/[^\s"<>]+token=[^\s"<>&]+/.exec(text)[0]);
      return pathname + search;
    },
    stop() {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => { server.close(resolve); });
    },
  };
}
