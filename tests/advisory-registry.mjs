// A stand-in for the npm registry, for npm audit: it posts the lockfile's packages to the bulk
// advisory endpoint, then reads the packument of each package an advisory names. The path's first
// part picks the answer: /advisories/ gives two made-up advisories, /none/ gives none, and /silent/
// never answers. It prints the port it listens on.
import { createServer } from 'node:http';

const ADVISORIES = { jscpd: [advisory(1, 'high')], knip: [advisory(2, 'moderate')] };

function advisory(id, severity) {
  return {
    id,
    url: `https://github.com/advisories/GHSA-made-up-${id}`,
    title: 'A made-up advisory',
    severity,
    vulnerable_versions: '>=0.0.0',
  };
}

function answer(request, kind) {
  if (request.method === 'POST') return kind === 'advisories' ? ADVISORIES : {};
  return { name: request.url.split('/').at(-1), versions: {} };
}

const server = createServer((request, response) => {
  const kind = request.url.split('/')[1];
  if (kind === 'silent') return;
  request.resume().on('end', () => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(answer(request, kind)));
  });
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
