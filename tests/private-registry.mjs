// A stand-in for a private npm registry, such as GitHub Packages: it serves one package only to a
// request that carries its token, and answers 401 to any other. It takes the token, the package's
// name and version and the path of its tarball, and prints the port it listens on.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename } from 'node:path';

const [token, name, version, tarballPath] = process.argv.slice(2);
const tarball = readFileSync(tarballPath);
const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`;

function packument(origin) {
  const dist = { tarball: `${origin}/${name}/-/${basename(tarballPath)}`, integrity };
  return {
    name,
    'dist-tags': { latest: version },
    versions: { [version]: { name, version, dist } },
  };
}

const server = createServer((request, response) => {
  if (request.headers.authorization !== `Bearer ${token}`) {
    response.writeHead(401).end();
  } else if (request.url.endsWith('.tgz')) {
    response.writeHead(200, { 'content-type': 'application/octet-stream' }).end(tarball);
  } else {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(packument(`http://${request.headers.host}`)));
  }
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
