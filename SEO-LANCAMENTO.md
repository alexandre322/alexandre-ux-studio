# Alexandre UX Studio — preparação técnica de SEO

## Estado local

A raiz contém os arquivos de origem. A pasta dist é a cópia de hospedagem, ignorada pelo Git. O robots.txt permite a leitura da página pelos robôs. A diretiva noindex, nofollow no HTML mantém a solicitação de não indexar. Ela não restringe o acesso público.

Sem domínio confirmado, a página usa imagens sociais relativas e não declara canonical nem og:url. Não há sitemap vazio ou com endereço de exemplo. O JSON-LD descreve uma Organization e um OfferCatalog com três serviços. Java continua em formação, fora do catálogo comercial.

## Atualizar a cópia local

Na raiz do repositório, com Node.js e Git disponíveis, execute `node preparar-seo.mjs`. O script sincroniza a página, os scripts, o CSS, o robots.txt e os recursos públicos selecionados pelas regras do Git. Não remove arquivos extras. Revise o conteúdo de dist antes de hospedar e mantenha documentos, backups e arquivos de trabalho fora dela. Se já houver sitemap na cópia, informe novamente a origem definitiva.

## Quando o domínio estiver confirmado

Escolha o domínio preferencial, com ou sem www. Configure DNS, certificado HTTPS e redirecionamento permanente das variantes para a origem escolhida. O gerador pressupõe hospedagem na raiz do domínio. Para uma subpasta, revise antes a resolução das URLs e o local do robots.txt.

No PowerShell, use o comando abaixo. Informe a origem HTTPS completa, sem caminhos, parâmetros ou fragmentos.

```powershell
$origem = Read-Host 'Origem HTTPS definitiva'
node preparar-seo.mjs "$origem"
```

O comando prepara apenas dist. Não publica e não libera a indexação. A validação de formato não confirma propriedade, DNS ou disponibilidade da hospedagem.

- index.html recebe a URL canônica, og:url, imagens sociais absolutas e os campos url e logo da organização.
- sitemap.xml contém apenas a página inicial canônica. As seções são âncoras da mesma página. Não há datas de alteração estimadas.
- robots.txt aponta para o sitemap absoluto. Na hospedagem, publique o conteúdo de dist diretamente na raiz, sem incluir o nome da pasta na URL.

## Conferência de lançamento

1. Verifique a resposta HTTP da página, do robots.txt, do sitemap, do logotipo e da imagem social. Confira o domínio em todas as URLs geradas.
2. Valide o JSON-LD no Schema Markup Validator e teste as prévias sociais na hospedagem. Confirme os preços, a navegação, as animações e a abertura manual do WhatsApp.
3. Mantenha noindex, nofollow durante a preparação. Quando a indexação for autorizada, atualize a meta robots na origem e a verificação correspondente em preparar-seo.mjs. Gere dist novamente e confira também o cabeçalho X-Robots-Tag da hospedagem.
4. Somente após liberar a indexação, envie o sitemap ao Google Search Console e inspecione a página canônica.
