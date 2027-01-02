import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isIP } from 'node:net';

process.chdir(dirname(fileURLToPath(import.meta.url)));
const [origin, ...extras] = process.argv.slice(2);
let html = readFileSync('index.html', 'utf8');
let robots = readFileSync('robots.txt', 'utf8');
const check = (condition, message) => { if (!condition) throw new Error(message); };
check(html.includes('name="robots" content="noindex, nofollow"'), 'Verifique o noindex na origem.');
const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
const org = JSON.parse(json);
check(org['@type'] === 'Organization' && org.hasOfferCatalog.itemListElement.length === 3, 'Confira o catálogo.');
let sitemap;
if (origin !== undefined) {
  check(!extras.length && /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\/?$/i.test(origin),
    'Informe somente a origem HTTPS definitiva, sem caminho, porta ou parâmetros.');
  const url = new URL(origin);
  check(!isIP(url.hostname) && !/\.(local|localhost|invalid|test|example)$/i.test(url.hostname), 'Domínio público necessário.');
  const home = url.href;
  const image = 'assets/img/alexandre-ux-social.png';
  check(html.split('content="' + image + '"').length === 3 && existsSync(image), 'Confira as imagens sociais.');
  check(!html.includes('rel="canonical"') && !html.includes('property="og:url"'), 'Revise as URLs já presentes.');
  org.url = home;
  org.logo = new URL('assets/alexandre/logo-ax-321.webp', home).href;
  html = html.replace(json, '\n  ' + JSON.stringify(org, null, 2).replaceAll('\n', '\n  ') + '\n  ')
    .replace(/<!-- Ao publicar,.*?-->/, '<link rel="canonical" href="' + home + '">\n  <meta property="og:url" content="' + home + '">')
    .replaceAll('content="' + image + '"', 'content="' + new URL(image, home).href + '"');
  check(html.includes('rel="canonical" href="' + home + '"'), 'Revise a posição da URL canônica.');
  sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>' + home + '</loc></url>\n</urlset>\n';
  robots = 'User-agent: *\nAllow: /\n\nSitemap: ' + home + 'sitemap.xml\n';
} else {
  check(!existsSync('dist/sitemap.xml'), 'Já existe um sitemap em dist. Informe a origem HTTPS para atualizar o conjunto.');
}

// Somente os recursos públicos selecionados pelo projeto vão para a hospedagem.
const assets = execFileSync('git', ['ls-files','-co','--exclude-standard','-z','--','assets'], {encoding:'utf8'}).split('\0').filter(Boolean);
const files = ['app.js','config.js','estilo.css',...assets];
for (const file of files) {
  const dest = 'dist/' + file;
  const src = readFileSync(file);
  if (existsSync(dest) && src.equals(readFileSync(dest))) continue;
  mkdirSync(dirname(dest), {recursive:true});
  copyFileSync(file, dest);
  check(src.equals(readFileSync(dest)), 'Falha na cópia de um recurso.');
}
writeFileSync('dist/index.html', html);
writeFileSync('dist/robots.txt', robots);
if (sitemap) writeFileSync('dist/sitemap.xml', sitemap);
console.log('Recursos públicos conferidos:', assets.length, '| sitemap:', Boolean(sitemap), '| noindex mantido');
