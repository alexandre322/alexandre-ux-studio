(() => {
  'use strict';
  const root = document.documentElement;
  const config = window.SITE?.frames;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width:600px)');
  const tablet = matchMedia('(max-width:1199px)');
  const portrait = matchMedia('(orientation:portrait)');
  const short = matchMedia('(max-height:620px), (max-width:360px)');
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const format = () => small.matches ? 'mobile' : tablet.matches ?
    (portrait.matches ? 'tablet-vertical' : 'tablet-horizontal') : 'desktop';
  
  const TOTAL_FRAMES = config?.total || 160;
  const CAPITULOS = [
    { id: 0, inicio: 0, fim: 31 },
    { id: 1, inicio: 32, fim: 63 },
    { id: 2, inicio: 64, fim: 95 },
    { id: 3, inicio: 96, fim: 127 },
    { id: 4, inicio: 128, fim: 159 }
  ];
  
  let running = false, raf = 0, active = null, lastFormat = '';
  const films = config ? [...document.querySelectorAll('[data-filme]')]
    .filter(el => config.capitulos.includes(el.dataset.filme))
    .map(el => {
      const canvas = el.querySelector('canvas');
      return { el, canvas, ctx: canvas.getContext('2d'), stage: el.querySelector('.cine-palco'),
        poster: el.querySelector('.cine-poster img'), caption: el.querySelector('.momento'),
        bar: el.querySelector('.cine-progresso'), cache: new Map(), pending: new Map(), failed: new Set(),
        generation: 0, target: 0, drawn: -1, kind: '', size: '' };
    }).filter(f => f.ctx) : [];

  const filmeEl = document.querySelector('.filme');
  const filmeCanvas = filmeEl?.querySelector('.filme-canvas');
  const filmePoster = filmeEl?.querySelector('.filme-poster img');
  const filmeCtx = filmeCanvas?.getContext('2d', { alpha: false });
  const filmeCache = new Map();
  const filmePending = new Map();
  const filmeFailed = new Set();
  let filmeGeneration = 0;

  let filmeDrawn = -1;
  let filmeKind = format();
  let filmeCapituloAtivo = -1;
  
  root.classList.add('js');
  const url = (f, i) => config.base + '/' + f.el.dataset.filme + '/' + f.kind +
    '/f_' + String(i + 1).padStart(4,'0') + '.webp';
  const filmeUrl = (i) => {
    let capitulo = 0;
    for (const c of CAPITULOS) {
      if (i >= c.inicio && i <= c.fim) { capitulo = c.id; break; }
    }
    const pasta = capitulo === 3 ? 'sistemas-java' : 'sites-responsivos';
    const frameLocal = capitulo === 3 ? i - 96 : i;
    return config.base + '/' + pasta + '/' + filmeKind + '/f_' + String(frameLocal + 1).padStart(4,'0') + '.webp';
  };
  const total = TOTAL_FRAMES;

  function clear(f, hide = false) {
    f.generation++;
    for (const img of f.pending.values()) { img.onload = img.onerror = null; img.removeAttribute('src'); }
    f.pending.clear(); f.cache.clear(); f.failed.clear();
    f.drawn = -1;
    if (hide) {
      f.canvas.classList.remove('pronto');
      f.ctx.clearRect(0,0,f.canvas.width,f.canvas.height);
      f.bar.style.setProperty('--andamento',0);
      f.caption.textContent=f.caption.dataset.textos.split('|')[0];
      delete f.el.dataset.quadro;
    }
  }
  function request(f,i) {
    if (!running || f !== active || f.pending.size>=4 || f.cache.has(i) || f.pending.has(i) || f.failed.has(i)) return;
    const img = new Image(), generation = f.generation;
    f.pending.set(i,img);
    img.decoding = 'async';
    img.onload = () => {
      if (generation !== f.generation) return;
      f.pending.delete(i);
      f.cache.set(i,img);
      if (f === active && running) schedule();
    };
    img.onerror = () => {
      if (generation !== f.generation) return;
      f.pending.delete(i);
      f.failed.add(i);
      if (f === active && running) schedule();
    };
    img.src = url(f,i);
  }
  function updateCanvas(f) {
    const bounds=f.canvas.getBoundingClientRect();
    const dpr=Math.min(devicePixelRatio||1, 1.5);
    const w=Math.max(1,Math.round(bounds.width*dpr)), h=Math.max(1,Math.round(bounds.height*dpr));
    if (f.canvas.width!==w || f.canvas.height!==h) {
      f.canvas.width=w; f.canvas.height=h;
      f.drawn=-1; f.canvas.classList.remove('pronto');
    }
  }
  function draw(f,i) {
    const img=f.cache.get(i);
    if (!img || !img.naturalWidth || i===f.drawn) return;
    const w=f.canvas.width,h=f.canvas.height;
    const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
    const iw=img.naturalWidth*scale, ih=img.naturalHeight*scale;
    f.ctx.clearRect(0,0,w,h);
    f.ctx.fillStyle='#08060e'; f.ctx.fillRect(0,0,w,h);
    f.ctx.drawImage(img,(w-iw)/2,(h-ih)/2,iw,ih);
    f.drawn=i; f.canvas.classList.add('pronto');
    f.el.dataset.quadro=String(i+1);
    const p=i/Math.max(1,total-1);
    f.bar.style.setProperty('--andamento',p);
    const labels=f.caption.dataset.textos.split('|');
    f.caption.textContent=labels[Math.min(labels.length-1,Math.floor(p*labels.length))];
  }
  function schedule() {
    if (!raf && running && !document.hidden) raf=requestAnimationFrame(tick);
  }
  function tick() {
    raf=0;
    if (!running || document.hidden) return;
    const head=document.querySelector('.header-flutuante')?.getBoundingClientRect().height || 72;
    let best=null, bestArea=0;
    for (const f of films) {
      if(f.el.classList.contains('sem-filme')) continue;
      const r=f.el.getBoundingClientRect();
      const area=Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(head,r.top));
      if(area>bestArea){ best=f;bestArea=area; }
    }
    if(best!==active){ if(active) clear(active); active=best; }
    if(!active) return;
    const f=active, r=f.el.getBoundingClientRect();
    const distance=Math.max(1,f.el.offsetHeight-f.stage.offsetHeight);
    const p=clamp((head-r.top)/distance,0,1);
    f.target=Math.round(p*(total-1));
    updateCanvas(f);
    const order=[0,1,-1,2,-2,4,-4,8,-8,16,-16].map(d=>f.target+d)
      .filter(i=>i>=0&&i<total);
    for (const i of order) request(f,i);
    if(f.cache.has(f.target)) draw(f,f.target);
    else if (f.cache.size) {
      const nearest=[...f.cache.keys()].sort((a,b)=>Math.abs(a-f.target)-Math.abs(b-f.target))[0];
      if(f.drawn<0 || Math.abs(nearest-f.target)<Math.abs(f.drawn-f.target)) draw(f,nearest);
    }
    const keep=[...f.cache.keys()].sort((a,b)=>Math.abs(a-f.target)-Math.abs(b-f.target)).slice(0,12);
    for(const i of f.cache.keys()) if(!keep.includes(i))f.cache.delete(i);
  }
  function setup() {
    const next=format(), enabled=!reduce.matches&&!short.matches&&films.length>0;
    root.classList.toggle('estatico',!enabled);
    running=enabled;
    cancelAnimationFrame(raf); raf=0;
    if(next!==lastFormat || !enabled) {
      for(const f of films){clear(f,true);f.kind=next;f.el.dataset.formato=next;}
      active=null; lastFormat=next;
    }
    for(const f of films) f.el.classList.remove('sem-filme');
    const overflow=enabled ? films.filter(f=>f.stage.scrollHeight>f.stage.clientHeight+2 || f.canvas.clientHeight<150) : [];
    for(const f of overflow){
      f.el.classList.add('sem-filme');clear(f,true);
    }
    if(enabled) schedule();
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',setup,{passive:true});
  reduce.addEventListener('change',setup);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){cancelAnimationFrame(raf);raf=0; if(active)clear(active);active=null;}
    else schedule();
  });
  for(const f of films) f.poster.addEventListener('error',()=>f.poster.hidden=true);
  setup();

  const menu=document.querySelector('#menu'), toggle=document.querySelector('.menu-botao');
  if(menu&&toggle){
    const close=()=>{menu.classList.remove('aberto');toggle.setAttribute('aria-expanded','false');toggle.textContent='Menu';};
    toggle.addEventListener('click',()=>{
      const open=toggle.getAttribute('aria-expanded')!=='true';
      if(!open)close();
      else{menu.classList.add('aberto'); toggle.setAttribute('aria-expanded','true');toggle.textContent='Fechar';}
    });
    menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',close));
    addEventListener('keydown',e=>{if(e.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){close();toggle.focus();}});
    matchMedia('(max-width:768px)').addEventListener('change',close);
  }
  document.querySelectorAll('[data-ano]').forEach(el=>el.textContent=new Date().getFullYear());
  const form=document.querySelector('#briefing');
  const whatsappBtn=document.querySelector('#whatsapp-btn');
  const whatsappNumero=window.SITE?.whatsappNumero?.trim() || '';
  // O atalho do cabeçalho é independente do pedido revisado no formulário.
  if(whatsappBtn){
    if(whatsappNumero){
      const destino=new URL('https://wa.me/'+whatsappNumero);
      destino.searchParams.set('text','Olá! Gostaria de solicitar um projeto.');
      whatsappBtn.href=destino.href;
    }else{
      whatsappBtn.addEventListener('click',e=>{
        e.preventDefault();
        alert('O WhatsApp ainda não está configurado.');
      });
    }
  }
  if(form){
    const button=form.querySelector('button[type="submit"]'), status=form.querySelector('#form-status');
    const tipoSelect=form.querySelector('#tipo');
    const whatsappFormBtn=form.querySelector('#whatsapp-form-btn');
    const whatsappOrientacao=form.querySelector('#whatsapp-orientacao');
    const avisoInicial=status.textContent;
    function limparResumo(){
      if(whatsappFormBtn)whatsappFormBtn.hidden=true;
      if(whatsappOrientacao)whatsappOrientacao.hidden=true;
      status.textContent=avisoInicial;
    }
    document.querySelectorAll('[data-servico]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        const servico=btn.dataset.servico;
        limparResumo();
        if(servico==='institucional') tipoSelect.value='Site institucional responsivo';
        else if(servico==='cinematografico-essencial') tipoSelect.value='Site cinematográfico — Essencial';
        else if(servico==='cinematografico-premium') tipoSelect.value='Site cinematográfico — Premium';
        else if(servico==='java') tipoSelect.value='Conversar sobre Java';
      });
    });
    document.querySelectorAll('[data-resetar]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        tipoSelect.value='';
        limparResumo();
      });
    });
    form.addEventListener('input',limparResumo);
    form.addEventListener('submit',e=>{
      e.preventDefault();
      if(!form.reportValidity())return;
      const tipo=form.querySelector('#tipo').value, texto=form.querySelector('#objetivo').value.trim();
      if(!tipo||!texto){status.textContent='Preencha todos os campos.';return;}
      status.textContent='Resumo do pedido\nTipo: '+tipo+'\nObjetivo: '+texto;
      if(whatsappFormBtn)whatsappFormBtn.hidden=false;
      if(whatsappOrientacao)whatsappOrientacao.hidden=false;
    });
    if(whatsappFormBtn){
      whatsappFormBtn.addEventListener('click',e=>{
        e.preventDefault();
        if(!whatsappNumero){
          alert('O WhatsApp ainda não está configurado.');
          return;
        }
        abrirWhatsAppForm(whatsappNumero);
      });
    }
    function abrirWhatsAppForm(numero){
      const tipo=form.querySelector('#tipo').value;
      const objetivo=form.querySelector('#objetivo').value.trim();
      if(!tipo||!objetivo)return;
      const mensagem='Olá! Gostaria de solicitar um orçamento ao Alexandre UX Studio.\n\nTipo de projeto: '+tipo+'\n\nObjetivo do projeto: '+objetivo;
      window.open('https://wa.me/'+numero+'?text='+encodeURIComponent(mensagem),'_blank','noopener,noreferrer');
    }
    button.disabled=false;
  }
  
  const header=document.querySelector('.header-flutuante');
  if(header){
    let lastScroll=0;
    addEventListener('scroll',()=>{
      const scroll=pageYOffset;
      header.classList.toggle('scrolled',scroll>50);
      lastScroll=scroll;
    },{passive:true});
  }
  
  if(filmeEl&&filmeCanvas&&filmeCtx){
    let filmeRaf=0;
    let enabled=false;
    const filmeCarregando=filmeEl.querySelector('.filme-carregando');
    const filmeCarregandoPct=filmeEl.querySelector('.filme-carregando-pct');
    const filmeCarregandoPreenchimento=filmeEl.querySelector('.filme-carregando-preenchimento');
    const filmeDica=filmeEl.querySelector('.filme-dica');
    const filmeCapitulos=filmeEl.querySelectorAll('.filme-capitulo');
    const filmeTrilhoItens=filmeEl.querySelectorAll('[data-trilho-item]');
    const filmeTrilhoPreenchimento=filmeEl.querySelector('.filme-trilho-preenchimento');
    
    function filmeRequest(i){
      if(filmePending.size>=6||filmeCache.has(i)||filmePending.has(i)||filmeFailed.has(i))return;
      const img=new Image(),generation=filmeGeneration;
      filmePending.set(i,img);
      img.decoding='async';
      img.onload=()=>{
        if(generation!==filmeGeneration)return;
        filmePending.delete(i);
        filmeCache.set(i,img);
        filmeSchedule();
      };
      img.onerror=()=>{
        if(generation!==filmeGeneration)return;
        filmePending.delete(i);
        filmeFailed.add(i);
        filmeSchedule();
      };
      img.src=filmeUrl(i);
    }
    
    function filmeDraw(i){
      const img=filmeCache.get(i);
      if(!img||!img.naturalWidth||i===filmeDrawn)return;
      const bounds={width:filmeCanvas.clientWidth,height:filmeCanvas.clientHeight};
      const dpr=Math.min(devicePixelRatio||1,2);
      const w=Math.round(bounds.width*dpr),h=Math.round(bounds.height*dpr);
      if(filmeCanvas.width!==w||filmeCanvas.height!==h){
        filmeCanvas.width=w;filmeCanvas.height=h;
      }
      const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight);
      const iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
      const x=(w-iw)/2,y=(h-ih)/2;
      filmeCtx.clearRect(0,0,w,h);
      filmeCtx.drawImage(img,x,y,iw,ih);
      filmeDrawn=i;
      filmeCanvas.classList.add('pronto');
    }
    
    function filmeSchedule(){
      if(!filmeRaf&&!document.hidden)filmeRaf=requestAnimationFrame(filmeTick);
    }
    
    function filmeTick(){
      filmeRaf=0;
      if(document.hidden||!enabled)return;
      const rect=filmeEl.getBoundingClientRect();
      if(rect.bottom<=0||rect.top>=innerHeight)return;
      const height=Math.max(1,rect.height-filmeCanvas.clientHeight);
      const progress=clamp(-rect.top/height,0,1);
      const frame=Math.round(progress*(TOTAL_FRAMES-1));
      // Priorize o quadro visível mesmo quando a fila de antecipação estiver cheia.
      if(filmePending.size>=6&&!filmePending.has(frame)&&!filmeCache.has(frame)){
        const distant=[...filmePending.keys()].find(i=>Math.abs(i-frame)>8);
        if(distant!==undefined){
          const stale=filmePending.get(distant);
          stale.onload=stale.onerror=null;
          stale.removeAttribute('src');
          filmePending.delete(distant);
        }
      }
      
      // O pôster responsivo já exibe o quadro zero. Antecipe só após a rolagem.
      const order=(frame===0 ? [0] : [0,1,-1,2,-2,4,-4,8,-8]).map(d=>frame+d).filter(i=>i>=0&&i<TOTAL_FRAMES);
      if(frame===0 && !filmeCanvas.classList.contains('pronto') && filmePoster && !filmePoster.hidden){
        if(!filmePoster.complete)return;
        if(filmePoster.naturalWidth){
          if(filmeCarregando)filmeCarregando.dataset.pronto='true';
          filmeCapitulos.forEach((el,i)=>el.classList.toggle('ativo',i===0));
          filmeCapituloAtivo=0;
          return;
        }
      }
      for(const i of order)filmeRequest(i);
      
      if(filmeCache.has(frame))filmeDraw(frame);
      else if(filmeCache.size){
        const nearest=[...filmeCache.keys()].sort((a,b)=>Math.abs(a-frame)-Math.abs(b-frame))[0];
        if(filmeDrawn<0||Math.abs(nearest-frame)<Math.abs(filmeDrawn-frame))filmeDraw(nearest);
      }
      
      if(filmeCarregando?.dataset.pronto!=='true' && (filmeDrawn>=0||!filmePending.size)){
        if(filmeCarregandoPct)filmeCarregandoPct.textContent='100';
        filmeCarregandoPreenchimento?.style.setProperty('--carregando-pct',1);
        if(filmeCarregando)filmeCarregando.dataset.pronto='true';
      }
      if(filmeCache.size>20){
        const keep=[...filmeCache.keys()].sort((a,b)=>Math.abs(a-frame)-Math.abs(b-frame)).slice(0,20);
        for(const i of filmeCache.keys())if(!keep.includes(i))filmeCache.delete(i);
      }
      
      const visibleFrame=filmeDrawn<0?frame:filmeDrawn;
      let capitulo=-1;
      for(const c of CAPITULOS){
        if(visibleFrame>=c.inicio&&visibleFrame<=c.fim){capitulo=c.id;break;}
      }
      if(capitulo!==filmeCapituloAtivo){
        filmeCapituloAtivo=capitulo;
        filmeCapitulos.forEach((el,i)=>el.classList.toggle('ativo',i===capitulo));
        filmeTrilhoItens.forEach((el,i)=>el.dataset.ativo=String(i===capitulo));
      }
      
      if(filmeTrilhoPreenchimento)filmeTrilhoPreenchimento.style.setProperty('--trilho-progresso',progress);
      if(filmeDica&&progress>0.02)filmeDica.classList.add('oculto');
      else if(filmeDica&&progress<=0.02)filmeDica.classList.remove('oculto');
    }
    
    filmePoster?.addEventListener('load',filmeSchedule);
    filmePoster?.addEventListener('error',filmeSchedule);
    function refreshHero(){
      const next=format(), animate=!reduce.matches&&!short.matches;
      if(next!==filmeKind||animate!==enabled){
        filmeKind=next;
        enabled=animate;
        filmeGeneration++;
        filmeCache.clear();
        filmePending.clear();
        filmeFailed.clear();
        filmeCanvas.classList.remove('pronto');
      }
      filmeDrawn=-1;
      if(enabled)filmeSchedule();
    }
    addEventListener('scroll',()=>{if(enabled)filmeSchedule();},{passive:true});
    addEventListener('resize',refreshHero,{passive:true});
    reduce.addEventListener('change',refreshHero);
    refreshHero();
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){cancelAnimationFrame(filmeRaf);filmeRaf=0;}
      else filmeSchedule();
    });
  }
})();
