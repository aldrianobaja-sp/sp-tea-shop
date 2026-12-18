(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const { drinks, toppings, upgrade } = Catalog;
  const page = document.body.dataset.page;
  const screen = $('#screen');
  const params = new URLSearchParams(location.search);
  const money = price => 'S$' + (price / 100).toFixed(2);
  const drink = id => drinks.find(d => d.id === id);
  const topping = id => toppings.find(t => t.id === id);
  const art = id => '<img class="art" width="140" height="140" alt="" src="assets/art/' + id + '.svg">';
  const cupText = n => n + (n === 1 ? ' cup' : ' cups');
  const stockText = n => n ? cupText(n) + ' left' : 'Sold out · 0 left';
  const orderNo = n => '#' + String(n).padStart(3,'0');
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const iceText = {normal:'Normal ice',less:'Less ice',none:'No ice'};
  const date = new Intl.DateTimeFormat('en-SG',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Singapore'});
  // Escape anything that may originate in a note or a stored receipt.
  const esc = text => String(text).replace(/[&<>"']/g,ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[ch]);
  const arrow = '<svg class="icon" viewBox="0 0 24 24" role="presentation" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
  const back = (to,label) => '<a href="'+to+'" class="text-link back">'+arrow+label+'</a>';
  const link = (to,label) => '<a href="'+to+'" class="btn">'+label+arrow+'</a>';
  function setScreen(html) {
    screen.innerHTML = html;
    screen.removeAttribute('aria-busy');
  }
  function empty(title,body,url='menu.html',cta='View menu') {
    setScreen(`<section class="empty">${art('logo')}<h1>${title}</h1><p>${body}</p>${link(url,cta)}</section>`);
  }
  function alertUser(msg='') {
    const el=$('#error');
    el.textContent=msg;
    el.hidden=!msg;
    if(msg) el.scrollIntoView({block:'nearest'});
  }

  if (page === 'reset') {
    // Reset only this browser's shop record. No other page links here.
    function restore() {
      try {
        Shop.reset();
        empty('Shop reset','Original drink counts restored. Your cart and order history are empty.','index.html','Return to shop');
      } catch(e) {
        empty('Couldn’t reset the shop',esc(e.message),'index.html','Return to shop');
      }
    }
    restore();
    window.addEventListener('pageshow', e => { if(e.persisted) restore(); });
    return;
  }

  const menuToggle = $('#toggle');
  function showNav(isOpen) {
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
    $('header').classList.toggle('open', isOpen);
  }
  menuToggle.addEventListener('click',e=>{
    const open=menuToggle.getAttribute('aria-expanded')!=='true';
    showNav(open);
    if(open && e.detail===0) $('#nav a').focus();
  });
  document.addEventListener('click',e=>{if(!menuToggle.contains(e.target)) showNav(false);});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && menuToggle.getAttribute('aria-expanded')==='true') {
      showNav(false);
      menuToggle.focus();
    }
  });
  document.addEventListener('focusin',e=>{if(!e.target.closest('header'))showNav(false);});
  window.addEventListener('pageshow',()=>showNav(false));

  let state;
  let draft;
  let editing=null;
  const quantityFor = (id,key=null) => state.cart.reduce((n,i)=>n+(i.id===id && i.key!==key?i.qty:0),0);
  function badge() {
    const count=state.cart.reduce((n,i)=>n+i.qty,0);
    $('[data-count]').textContent=count;
    $('.cart-link').setAttribute('aria-label','Cart, '+cupText(count));
  }
  function availability() {
    for(const el of document.querySelectorAll('[data-stock]')) {
      const count=state.stock[el.dataset.stock];
      el.textContent=stockText(count);
      el.classList.toggle('low',count<=2);
      el.closest('.product')?.classList.toggle('sold',count===0);
    }
  }

  // A shared controller handles both a new drink link and editing an existing line.
  function stepper(q,max,key='') {
    return `<div class="stepper" data-key="${esc(key)}">
      <button type="button" data-delta="-1" aria-label="Decrease quantity" ${q<=1?'disabled':''}>−</button>
      <output aria-live="polite">${q}</output>
      <button type="button" data-delta="1" aria-label="Increase quantity" ${q>=max?'disabled':''}>+</button>
    </div>`;
  }
  function choices(legend,name,options) {
    return `<fieldset><legend>${legend}</legend><div class="choice-row">${options.map(([value,label])=>
      `<label class="choice"><input type="radio" name="${name}" value="${value}" ${draft[name]===value?'checked':''}><span>${label}</span></label>`
    ).join('')}</div></fieldset>`;
  }
  function selectedDrink() {
    const id=params.get('id');
    editing=params.get('edit');
    const d=drink(id);
    if(!d) return empty('Pick a drink','Take a look at the menu to choose your brew.');
    const original=editing===null ? null : state.cart.find(i=>i.key===editing && i.id===id);
    if(editing!==null && !original) return empty('Your cart has changed','Open your cart to review the latest items.','cart.html','View cart');
    if(!draft) draft=original ? {...original} : {
      id,size:params.get('size')==='large'?'large':'regular',qty:1,
      sugar:100,ice:'normal',note:'',
      toppings:[...new Set(params.getAll('top').flatMap(x=>x.split(',')).filter(t=>topping(t)))]
    };
    const stock=state.stock[id];
    const inCart=quantityFor(id,editing);
    const max=stock-inCart;
    if(max>0)draft.qty=Math.min(max,draft.qty);
    document.title=d.name+' · SP Tea Shop';
    const form=`<form id="customise">
       ${choices('Size','size',[['regular','Regular <small>'+money(d.price)+'</small>'],['large','Large <small>+'+money(upgrade)+'</small>']])}
       ${choices('Sugar level','sugar',[0,25,50,75,100].map(n=>[n,n+'%']))}
       ${choices('Ice','ice',Object.entries(iceText))}
       <fieldset><legend>Toppings <small>Optional</small></legend>
        <div class="top-options">${toppings.map(t=>
          `<label class="choice"><input type="checkbox" name="top" value="${t.id}" ${draft.toppings.includes(t.id)?'checked':''}><span>${art(t.id)}<b>${t.name}</b><small>+${money(t.price)}</small></span></label>`
        ).join('')}</div>
       </fieldset>
       <label class="note-title" for="note">Special request <small>Optional</small></label>
       <input id="note" name="note" type="text" maxlength="120" autocomplete="off" placeholder="e.g. No straw" value="${esc(draft.note)}">
       <div class="buy"><div id="adjust">${stepper(draft.qty,max)}</div>
        <button class="btn" type="submit">${original?'Save changes':'Add to cart'} <span id="amount" aria-live="polite"></span></button>
       </div>
       <p class="limit" aria-live="polite"></p>
      </form>`;
    const noStock=stock>0 ? `<p>All remaining cups of ${d.name} are in your cart.</p>${link('cart.html','View cart')}` :
        `<p>This drink has sold out in both sizes.</p>${link('menu.html','Choose another drink')}`;
    setScreen(`${original?back('cart.html','Back to cart'):back('menu.html','Back to menu')}
      <div class="drink-view">
        <div class="product-stage t-${id}">${art(id)}</div>
        <div class="settings"><div class="drink-meta"><span>${d.category}</span><span class="stock ${stock<=2?'low':''}">${stockText(stock)}</span></div>
        <h1>${d.name}</h1><p class="lead">${d.description}</p>
        ${max>0?form:'<div class="no-stock">'+noStock+'</div>'}
        </div>
      </div>`);
    if(max<=0) return;
    const formEl=$('#customise');
    function update() {
      const v=new FormData(formEl);
      Object.assign(draft,{size:v.get('size'),toppings:v.getAll('top'),sugar:Number(v.get('sugar')),ice:v.get('ice'),note:v.get('note')});
      $('#amount').textContent='· '+money(Shop.unit(draft)*draft.qty);
      $('#adjust output').textContent=draft.qty;
      $('#adjust [data-delta="-1"]').disabled=draft.qty<=1;
      $('#adjust [data-delta="1"]').disabled=draft.qty>=max;
      $('.limit').textContent=inCart>0 ? cupText(inCart)+' already in your cart. You can add up to '+max+' here.' :
        draft.qty===max ? 'You’ve selected all remaining cups of this drink.' : '';
    }
    update();
    formEl.addEventListener('input',update);
    formEl.addEventListener('click',e=>{
      const el=e.target.closest('[data-delta]');
      if(!el)return;
      draft.qty=Math.max(1,Math.min(max,draft.qty+Number(el.dataset.delta)));
      update();
    });
    formEl.addEventListener('submit',e=>{
      e.preventDefault();
      update();
      const btn=formEl.querySelector('[type=submit]');
      if(btn.disabled)return;
      btn.disabled=true;
      try {
        Shop.setItem(draft,editing,state.rev);
        location.assign('cart.html');
      } catch(err) {btn.disabled=false; refresh(true); alertUser(err.message);}
    });
  }

  function itemCard(i,order=false) {
    const d=drink(i.id);
    const extras=order?i.extras:i.toppings.map(topping);
    const each=order?i.unit:Shop.unit(i);
    const extra=order?i.upgrade:(i.size==='large'?upgrade:0);
    const sums=[money(order?i.base:d.price)+' base'];
    if(extra)sums.push(money(extra)+' Large');
    extras.forEach(t=>sums.push(money(t.price)+' '+esc(t.name)));
    const controls=order?'':`<div class="line-actions">
      ${stepper(i.qty,state.stock[i.id]-quantityFor(i.id,i.key),i.key)}
      <a class="mini" href="drink.html?id=${i.id}&amp;edit=${encodeURIComponent(i.key)}">Edit</a>
      <button class="mini" type="button" data-remove="${esc(i.key)}">Remove</button>
      </div>`;
    return `<article class="line-item">
       <div class="mini-art t-${i.id}">${art(i.id)}</div>
       <div class="line-copy"><div class="line-head"><h3>${order?i.qty+' × ':''}${esc(order?i.name:d.name)}</h3>
        <strong>${money(i.qty*each)}</strong></div>
       <p>${cap(i.size)} · ${i.sugar}% sugar · ${iceText[i.ice]}</p>
       ${i.note?'<p class="special">Note: '+esc(i.note)+'</p>':''}
       <p class="formula">${sums.join(' + ')}${sums.length>1?' = '+money(each):''} per cup</p>
       ${controls}
       </div></article>`;
  }
  function receipt(o) {
    return `<div class="receipt-lines">${o.items.map(i=>itemCard(i,true)).join('')}
      <div class="sum"><span>Total · ${cupText(o.items.reduce((n,i)=>n+i.qty,0))}</span><strong>${money(o.total)}</strong></div></div>`;
  }
  function when(o) {return esc(date.format(new Date(o.at)))+' SGT';}
  function renderCart() {
    if(params.has('receipt')) {
      const o=state.orders.find(order=>order.id===Number(params.get('receipt'))&&order.at===params.get('at'));
      if(!o)return empty('Receipt unavailable','See the receipts saved in this browser.','orders.html','My orders');
      document.title='Receipt '+orderNo(o.id)+' · SP Tea Shop';
      setScreen(`<div class="done"><div class="thanks">${art('logo')}<div>
       <h1>Thanks for your order!</h1>
       <p>${o.id===1?'Your first demo order':'Demo order '+orderNo(o.id)} is saved. No payment or pickup is needed.</p></div></div>
       <section class="paper"><div class="receipt-head"><h2>Receipt ${orderNo(o.id)}</h2><span>${when(o)}</span></div>${receipt(o)}</section>
       <div class="actions">${link('menu.html','Back to menu')}<a href="orders.html" class="text-link">My orders ${arrow}</a></div></div>`);
      return;
    }
    if(!state.cart.length) return empty('Your cart is empty','Pick a drink and make it yours.');
    const total=state.cart.reduce((n,i)=>n+i.qty*Shop.unit(i),0);
    const num=state.cart.reduce((n,i)=>n+i.qty,0);
    setScreen(`<div class="section-title"><h1>Your cart</h1><a class="text-link" href="menu.html">Add drinks ${arrow}</a></div>
     <div class="cart-grid"><section class="paper" aria-label="Cart items">${state.cart.map(i=>itemCard(i)).join('')}</section>
     <aside class="checkout"><h2>Order summary</h2>
      <div class="sum"><span>${cupText(num)}</span><strong aria-live="polite">${money(total)}</strong></div>
      <p>Demo orders are saved in this browser. No payment will be taken or drinks prepared.</p>
      <button type="button" id="place" class="btn">Place demo order ${arrow}</button>
     </aside></div>`);
  }
  if(page==='cart') screen.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b||b.disabled)return;
    try {
      alertUser();
      if(b.id==='place'){
        b.disabled=true;
        const o=Shop.checkout(state.rev);
        params.set('receipt',o.id);
        params.set('at',o.at);
        history.replaceState(null,'','cart.html?'+params.toString());
        state=Shop.read(); badge(); renderCart();
        window.scrollTo(0,0);
        $('main').focus({preventScroll:true});
        return;
      }
      const key=b.dataset.remove||b.closest('[data-key]')?.dataset.key;
      const i=state.cart.findIndex(x=>x.key===key);
      if(i<0)return;
      const delta=b.dataset.delta;
      state=delta?Shop.quantity(key,state.cart[i].qty+Number(delta),state.rev):Shop.remove(key,state.rev);
      badge();renderCart();
      if(e.detail===0) {
        const row=document.querySelectorAll('.line-item')[i];
        (row?.querySelector(delta?'[data-delta="'+delta+'"]:enabled':'[data-remove]')||row?.querySelector('button:enabled')||$('#main')).focus({preventScroll:true});
      }
    } catch(err){refresh(true);alertUser(err.message);}
  });

  function renderOrders(){
    if(!state.orders.length)return empty('No orders yet','Your demo receipts will appear here on this device.');
    const n=state.orders.length;
    setScreen(`<div class="history"><h1>My orders</h1><p class="intro">${n} demo order${n===1?'':'s'} saved in this browser.</p>`+
      state.orders.map((o,i)=>`<details class="paper" ${i===0?'open':''}>
      <summary><span><b>Order ${orderNo(o.id)}</b><small>${when(o)}</small></span>
       <strong>${money(o.total)}</strong>${arrow}</summary>${receipt(o)}</details>`).join('')+
       link('menu.html','Browse menu')+'</div>');
  }

  function refresh(force=false) {
    try {
      const next=Shop.read();
      if(!force && state?.rev===next.rev)return;
      state=next; badge(); alertUser();
      if(page==='drink')selectedDrink();
      else if(page==='cart')renderCart();
      else if(page==='orders')renderOrders();
      else availability();
    } catch(err) {
      if(screen) screen.setAttribute('aria-busy','false');
      alertUser(err.message);
    }
  }
  refresh();
  Shop.subscribe(()=>refresh());
})();
