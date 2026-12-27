// A stand-in for the npm registry, for npm audit: it answers the bulk advisory request with the
// answer it takes, and sends every other request on to the npm registry. low and moderate give a
// made-up advisory of that severity for jscpd, none gives none, and silent never answers. It
// prints the port it listens on.
import { createServer } from 'node:http';

const NPM_REGISTRY = 'https://registry.npmjs.org';
// npm caches what it reads of an advisory by its package and id, so each severity has its own id.
const IDS = { low: 1, moderate: 2 };

const [answer] = process.argv.slice(2);

function advisories() {
  if (answer === 'none') return {};
  const advisory = {
    id: IDS[answer],
    url: `https://github.com/advisories/GHSA-made-up-${IDS[answer]}`,
    title: 'A made-up advisory',
    severity: answer,
    vulnerable_versions: '>=0.0.0',
  };
  return { jscpd: [advisory] };
}

const server = createServer((request, response) => {
  if (answer === 'silent') return;
  if (request.method === 'GET') {
    response.writeHead(302, { location: new URL(request.url, NPM_REGISTRY).href }).end();
    return;
  }
  request.resume().on('end', () => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(advisories()));
  });
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
