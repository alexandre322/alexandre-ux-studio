(() => {
  'use strict';
  const root = document.documentElement;
  const config = window.SITE?.frames;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width:600px)');
  const tablet = matchMedia('(max-width:1199px)');
  const portrait = matchMedia('(orientation:portrait)');
  const short = matchMedia('(max-width:360px)');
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
        bar: el.querySelector('.cine-progresso'), cache: new Map(), pending: new Map(), failed: new Set(), retried: new Set(),
        generation: 0, target: 0, drawn: -1, kind: '', size: '', queue: {} };
    }).filter(f => f.ctx) : [];

  const filmeEl = document.querySelector('.filme');
  const filmeCanvas = filmeEl?.querySelector('.filme-canvas');
  const filmePoster = filmeEl?.querySelector('.filme-poster img');
  const filmeCtx = filmeCanvas?.getContext('2d', { alpha: false });
  const filmeCache = new Map();
  const filmePending = new Map();
  const filmeFailed = new Set();
  let filmeGeneration = 0;
  let filmeTarget = 0;
  let filmeDrawn = -1;
  let filmeKind = format();
  let filmeCapituloAtivo = -1;
  const filmeQueue = {};
  const filmeRetried = new Set();
  const ordem = (queue, target, offsets, limit) => {
    const delta = target - (queue.lastTarget ?? target);
    if (delta) { queue.direction = Math.sign(delta); queue.fast = Math.abs(delta) > 1; }
    queue.lastTarget = target;
    const direction = queue.direction || 1;
    const list = offsets.map(d => target + direction * d);
    if (queue.fast && list.length > 3) [list[1], list[3]] = [list[3], list[1]];
    return list.filter(i => i >= 0 && i < limit);
  };
  const retryFrame = (i, failed, retried, current, wake) => {
    failed.add(i);
    if (retried.has(i)) return;
    retried.add(i);
    setTimeout(() => {
      if (!current()) return;
      failed.delete(i);
      wake();
    }, 500);
  };
  const descartarAntigos = (pending, cache, target, limit) => {
    if (pending.size < limit || cache.has(target) || pending.has(target)) return;
    let pior = -1, piorDist = 0;
    for (const i of pending.keys()) {
      const d = Math.abs(i - target);
      if (d > piorDist) { piorDist = d; pior = i; }
    }
    if (pior < 0 || piorDist <= 2) return;
    const img = pending.get(pior);
    img.onload = img.onerror = null;
    img.removeAttribute('src');
    pending.delete(pior);
  };
  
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
  const total = config?.total || 160;

  function clear(f, hide = false) {
    f.generation++;
    for (const img of f.pending.values()) { img.onload = img.onerror = null; img.removeAttribute('src'); }
    f.pending.clear(); f.cache.clear(); f.failed.clear(); f.retried.clear();
    f.queue = {}; f.drawn = -1;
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
      retryFrame(i, f.failed, f.retried, () => generation === f.generation, schedule);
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
    const label=labels[Math.min(labels.length-1,Math.floor(p*labels.length))];
    if(f.caption.textContent!==label){
      f.caption.textContent=label;
      f.caption.classList.remove('entra');
      void f.caption.offsetWidth;
      f.caption.classList.add('entra');
    }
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
    descartarAntigos(f.pending, f.cache, f.target, 4);
    const order=ordem(f.queue, f.target, [0,1,-1,2,-2,4,-4,8,-8,16,-16], total);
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
    for(const f of films){
      f.el.classList.remove('sem-filme');
      if(enabled && (f.stage.scrollHeight>f.stage.clientHeight+2 || f.canvas.clientHeight<150)) {
        f.el.classList.add('sem-filme');clear(f,true);
      }
    }
    if(enabled) schedule();
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',setup,{passive:true});
  reduce.addEventListener('change',setup);
  short.addEventListener('change',setup);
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
    document.addEventListener('pointerdown',e=>{
      if(toggle.getAttribute('aria-expanded')==='true'&&!menu.contains(e.target)&&!toggle.contains(e.target))close();
    });
    matchMedia('(max-width:768px)').addEventListener('change',close);
  }
  document.querySelectorAll('[data-ano]').forEach(el=>el.textContent=new Date().getFullYear());
  const form=document.querySelector('#briefing');
  const whatsappBtn=document.querySelector('#whatsapp-btn');
  const whatsappNumero=window.SITE?.whatsappNumero?.trim() || '';
  let ultimoTipo='',ultimoObjetivo='';
  if(whatsappBtn){
    whatsappBtn.addEventListener('click',e=>{
      e.preventDefault();
      if(!whatsappNumero){
        alert('O WhatsApp ainda não está configurado.');
        return;
      }
      abrirWhatsApp(whatsappNumero);
    });
  }
  function abrirWhatsApp(numero){
    let mensagem='Olá! Gostaria de solicitar um projeto.';
    if(ultimoTipo) mensagem+='\n\nTipo: '+ultimoTipo;
    if(ultimoObjetivo) mensagem+='\nObjetivo: '+ultimoObjetivo;
    window.open('https://wa.me/'+numero+'?text='+encodeURIComponent(mensagem),'_blank','noopener,noreferrer');
  }
  if(form){
    const button=form.querySelector('button[type="submit"]'), status=form.querySelector('#form-status');
    const tipoSelect=form.querySelector('#tipo');
    const whatsappFormBtn=form.querySelector('#whatsapp-form-btn');
    const whatsappOrientacao=form.querySelector('#whatsapp-orientacao');
    const avisoInicial=status.textContent;
    function limparResumo(){
      ultimoTipo=ultimoObjetivo='';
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
        else if(servico==='java') tipoSelect.value='Explorar soluções em Java';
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
      ultimoTipo=tipo;
      ultimoObjetivo=texto;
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
    const filmeAtivo=()=>!reduce.matches&&!short.matches;
    const FILME_PRELOAD=6;
    let filmeLoaded=0;
    const filmeCarregando=filmeEl.querySelector('.filme-carregando');
    const filmeCarregandoPct=filmeEl.querySelector('.filme-carregando-pct');
    const filmeCarregandoPreenchimento=filmeEl.querySelector('.filme-carregando-preenchimento');
    const filmeDica=filmeEl.querySelector('.filme-dica');
    const filmeCapitulos=filmeEl.querySelectorAll('.filme-capitulo');
    const filmeTrilhoItens=filmeEl.querySelectorAll('[data-trilho-item]');
    const filmeTrilhoPreenchimento=filmeEl.querySelector('.filme-trilho-preenchimento');
    
    function filmeRequest(i){
      if(!filmeAtivo()||filmePending.size>=6||filmeCache.has(i)||filmePending.has(i)||filmeFailed.has(i))return;
      const img=new Image(),generation=filmeGeneration;
      filmePending.set(i,img);
      img.decoding='async';
      img.onload=()=>{
        if(generation!==filmeGeneration)return;
        filmePending.delete(i);
        filmeCache.set(i,img);
        filmeLoaded++;
        const pct=Math.min(1,filmeLoaded/FILME_PRELOAD);
        if(filmeCarregandoPct)filmeCarregandoPct.textContent=String(Math.round(pct*100)).padStart(2,'0');
        if(filmeCarregandoPreenchimento)filmeCarregandoPreenchimento.style.setProperty('--carregando-pct',pct);
        if(pct>=1&&filmeCarregando)filmeCarregando.dataset.pronto='true';
        filmeSchedule();
      };
      img.onerror=()=>{
        if(generation!==filmeGeneration)return;
        filmePending.delete(i);
        retryFrame(i, filmeFailed, filmeRetried, () => generation === filmeGeneration, filmeSchedule);
        if(filmeCarregando&&filmeLoaded+filmeFailed.size>=Math.min(FILME_PRELOAD,TOTAL_FRAMES))filmeCarregando.dataset.pronto='true';
        filmeSchedule();
      };
      img.src=filmeUrl(i);
    }
    
    function filmeDraw(i){
      const img=filmeCache.get(i);
      if(!img||!img.naturalWidth||i===filmeDrawn)return;
      const bounds=filmeCanvas.getBoundingClientRect();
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
      filmeEl.dataset.quadro=String(i+1);
    }
    
    function filmeSchedule(){
      if(!filmeRaf&&!document.hidden)filmeRaf=requestAnimationFrame(filmeTick);
    }
    
    function filmeTick(){
      filmeRaf=0;
      if(document.hidden||!filmeEl||!filmeAtivo())return;
      const rect=filmeEl.getBoundingClientRect();
      if(rect.bottom<=0||rect.top>=innerHeight)return;
      const height=filmeEl.offsetHeight-innerHeight;
      const progress=clamp(-rect.top/height,0,1);
      const frame=Math.round(progress*(TOTAL_FRAMES-1));
      filmeTarget=frame;
      
      descartarAntigos(filmePending, filmeCache, frame, 6);
      const order=ordem(filmeQueue, frame, [0,1,-1,2,-2,4,-4,8,-8], TOTAL_FRAMES);
      for(const i of order)filmeRequest(i);
      
      if(filmeCache.has(frame))filmeDraw(frame);
      else if(filmeCache.size){
        const nearest=[...filmeCache.keys()].sort((a,b)=>Math.abs(a-frame)-Math.abs(b-frame))[0];
        if(filmeDrawn<0||Math.abs(nearest-frame)<Math.abs(filmeDrawn-frame))filmeDraw(nearest);
      }
      
      const keep=[...filmeCache.keys()].sort((a,b)=>Math.abs(a-frame)-Math.abs(b-frame)).slice(0,20);
      for(const i of filmeCache.keys())if(!keep.includes(i))filmeCache.delete(i);
      
      const visivel=filmeDrawn<0?0:filmeDrawn;
      let capitulo=-1;
      for(const c of CAPITULOS){
        if(visivel>=c.inicio&&visivel<=c.fim){capitulo=c.id;break;}
      }
      if(capitulo!==filmeCapituloAtivo){
        filmeCapituloAtivo=capitulo;
        filmeCapitulos.forEach((el,i)=>el.classList.toggle('ativo',i===capitulo));
        filmeTrilhoItens.forEach((el,i)=>el.dataset.ativo=String(i===capitulo));
      }
      
      if(filmeTrilhoPreenchimento)filmeTrilhoPreenchimento.style.setProperty('--trilho-progresso',visivel/(TOTAL_FRAMES-1));
      if(filmeDica&&progress>0.02)filmeDica.classList.add('oculto');
      else if(filmeDica&&progress<=0.02)filmeDica.classList.remove('oculto');
    }
    
    function filmeSetup(){
      cancelAnimationFrame(filmeRaf);filmeRaf=0;
      if(!filmeAtivo()){
        filmeGeneration++;
        for(const img of filmePending.values()){img.onload=img.onerror=null;img.removeAttribute('src');}
        filmePending.clear();filmeCache.clear();filmeFailed.clear();filmeRetried.clear();
        filmeQueue.lastTarget=undefined;filmeQueue.direction=1;filmeQueue.fast=false;
        filmeDrawn=-1;filmeLoaded=0;filmeCapituloAtivo=-1;
        filmeCanvas.classList.remove('pronto');
        delete filmeEl.dataset.quadro;
        filmeCtx.clearRect(0,0,filmeCanvas.width,filmeCanvas.height);
        if(filmeCarregando){filmeCarregando.removeAttribute('data-pronto');if(filmeCarregandoPct)filmeCarregandoPct.textContent='00';}
        if(filmeCarregandoPreenchimento)filmeCarregandoPreenchimento.style.setProperty('--carregando-pct',0);
        if(filmeDica)filmeDica.classList.remove('oculto');
        if(filmeTrilhoPreenchimento)filmeTrilhoPreenchimento.style.setProperty('--trilho-progresso',0);
        return;
      }
      if(!filmeCache.size&&!filmePending.size)for(let i=0;i<Math.min(FILME_PRELOAD,TOTAL_FRAMES);i++)filmeRequest(i);
      filmeSchedule();
    }
    addEventListener('scroll',filmeSchedule,{passive:true});
    addEventListener('resize',()=>{
      const next=format();
      if(next===filmeKind){filmeSchedule();return;}
      filmeKind=next;
      filmeGeneration++;
      for(const img of filmePending.values()){img.onload=img.onerror=null;img.removeAttribute('src');}
      filmePending.clear();
      filmeCache.clear();
      filmeFailed.clear();
      filmeRetried.clear();
      filmeQueue.lastTarget=undefined;filmeQueue.direction=1;filmeQueue.fast=false;
      filmeDrawn=-1;filmeLoaded=0;filmeCapituloAtivo=-1;
      filmeCanvas.classList.remove('pronto');
      delete filmeEl.dataset.quadro;
      if(filmeCarregando){filmeCarregando.removeAttribute('data-pronto');if(filmeCarregandoPct)filmeCarregandoPct.textContent='00';}
      if(filmeCarregandoPreenchimento)filmeCarregandoPreenchimento.style.setProperty('--carregando-pct',0);
      if(filmeAtivo())for(let i=0;i<Math.min(FILME_PRELOAD,TOTAL_FRAMES);i++)filmeRequest(i);
      filmeSchedule();
    },{passive:true});
    reduce.addEventListener('change',filmeSetup);
    short.addEventListener('change',filmeSetup);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){cancelAnimationFrame(filmeRaf);filmeRaf=0;}
      else filmeSchedule();
    });
    filmeSetup();
  }
})();
