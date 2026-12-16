(function(){
  var NS="http://www.w3.org/2000/svg",TEAL="#1F5956",GRAY="#B4C1BF";
  function el(t,a,txt){var e=document.createElementNS(NS,t);for(var k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e}

  function chart(id,cfg){
    var box=document.getElementById(id),lastW=0,me=cfg.series.filter(function(s){return s.me})[0];
    var x0=cfg.xs[0],x1=cfg.xs[cfg.xs.length-1],last=cfg.xs.length-1;
    function draw(){
      var bw=box.clientWidth||760,small=bw<560;
      if(bw===lastW)return;lastW=bw;box.innerHTML="";
      var W=small?bw:760,H=small?Math.round(Math.min(280,bw*.8)):(cfg.h||340),m=small?{t:14,r:12,b:30,l:34}:{t:16,r:124,b:34,l:36},iw=W-m.l-m.r,ih=H-m.t-m.b;
      function x(v){return m.l+(v-x0)/(x1-x0)*iw}
      function y(v){return m.t+ih-v/cfg.ymax*ih}
      var svg=el("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":cfg.aria});
      if(cfg.band){
        svg.appendChild(el("rect",{x:x(cfg.band[0]),y:m.t,width:x(cfg.band[1])-x(cfg.band[0]),height:ih,fill:"#F1EEE8"}));
        svg.appendChild(el("text",{x:(x(cfg.band[0])+x(cfg.band[1]))/2,y:m.t+12,"text-anchor":"middle","font-size":11,fill:"#7b8785"},cfg.band[2]));
      }
      cfg.yticks.forEach(function(v){
        svg.appendChild(el("line",{x1:m.l,x2:m.l+iw,y1:y(v),y2:y(v),stroke:v?"#E6ECEB":"#9fb0ae"}));
        svg.appendChild(el("text",{x:m.l-6,y:y(v)+4,"text-anchor":"end","font-size":11,fill:"#52625F"},v+cfg.unit));
      });
      var every=cfg.tickEvery,minGap=small?46:0,prev=-1e9;
      cfg.labels.forEach(function(l,i){
        if(i%every!==0)return;var px=x(cfg.xs[i]);
        if(small&&i!==last&&(px-prev<minGap||x(x1)-px<minGap))return;
        if(small&&i===last&&cfg.labels.length>1&&(last%every!==0))return;
        prev=px;
        svg.appendChild(el("text",{x:px,y:H-9,"text-anchor":small&&i===last?"end":small&&i===0?"start":"middle","font-size":11,fill:"#52625F"},l));
      });
      function path(v){return v.map(function(p,i){return(i?"L":"M")+x(cfg.xs[i]).toFixed(1)+" "+y(p).toFixed(1)}).join(" ")}
      cfg.series.filter(function(s){return!s.me}).concat([me]).forEach(function(s){
        if(s.me)svg.appendChild(el("path",{d:path(s.v),fill:"none",stroke:"#fff","stroke-width":6,"stroke-linejoin":"round"}));
        svg.appendChild(el("path",{d:path(s.v),fill:"none",stroke:s.me?TEAL:GRAY,"stroke-width":s.me?3:1.75,"stroke-linejoin":"round","stroke-linecap":"round"}));
      });
      var labs=cfg.series.map(function(s){return{s:s,y:y(s.v[last])}}).sort(function(a,b){return a.y-b.y});
      for(var i=1;i<labs.length;i++)if(labs[i].y-labs[i-1].y<14)labs[i].y=labs[i-1].y+14;
      labs.forEach(function(l){
        svg.appendChild(el("circle",{cx:x(x1),cy:y(l.s.v[last]),r:l.s.me?4.5:3,fill:l.s.me?TEAL:GRAY,stroke:"#fff","stroke-width":1.5}));
        if(!small)svg.appendChild(el("text",{x:x(x1)+10,y:l.y+4,"font-size":12,"font-weight":l.s.me?700:400,fill:l.s.me?"#1C2B2A":"#52625F"},l.s.k+" "+l.s.v[last].toFixed(1)+cfg.unit));
      });
      var cross=el("line",{y1:m.t,y2:m.t+ih,stroke:"#1C2B2A","stroke-dasharray":"3 3",visibility:"hidden"});svg.appendChild(cross);
      var dot=el("circle",{r:5,fill:TEAL,stroke:"#fff","stroke-width":2,visibility:"hidden"});svg.appendChild(dot);
      var hit=el("rect",{x:m.l-10,y:m.t,width:iw+20,height:ih,fill:"transparent"});svg.appendChild(hit);
      var tip=document.createElement("div");tip.className="tip";box.appendChild(tip);box.appendChild(svg);
      var leg=document.createElement("ul");leg.className="leg";
      leg.innerHTML=cfg.series.slice().sort(function(a,b){return b.v[last]-a.v[last]}).map(function(s){
        return'<li'+(s.me?' class="me"':'')+'><span'+(s.me?' class="me"':'')+'><i style="background:'+(s.me?TEAL:GRAY)+'"></i>'+s.k+'</span><span'+(s.me?' class="me"':'')+'>'+s.v[last].toFixed(1)+cfg.unit+' in '+cfg.labels[last]+'</span></li>'}).join("");
      box.appendChild(leg);
      function move(ev){
        var r=svg.getBoundingClientRect(),px=((ev.touches?ev.touches[0].clientX:ev.clientX)-r.left)/r.width*W,i=0,best=1e9;
        cfg.xs.forEach(function(v,j){var d=Math.abs(x(v)-px);if(d<best){best=d;i=j}});
        var cx=x(cfg.xs[i]);
        cross.setAttribute("x1",cx);cross.setAttribute("x2",cx);cross.setAttribute("visibility","visible");
        dot.setAttribute("cx",cx);dot.setAttribute("cy",y(me.v[i]));dot.setAttribute("visibility","visible");
        tip.innerHTML="<b>"+cfg.labels[i]+"</b>"+cfg.series.slice().sort(function(a,b){return b.v[i]-a.v[i]}).map(function(s){
          var t=s.k+": "+s.v[i].toFixed(1)+cfg.unit+(s.c?" <i>("+s.c[i].toLocaleString()+" reports)</i>":"");
          return s.me?"<strong>"+t+"</strong>":t}).join("<br>");
        tip.style.display="block";
        var left=cx/W*r.width+12;if(left+tip.offsetWidth>r.width)left=cx/W*r.width-tip.offsetWidth-12;
        tip.style.left=Math.max(0,left)+"px";
      }
      function out(){tip.style.display="none";cross.setAttribute("visibility","hidden");dot.setAttribute("visibility","hidden")}
      hit.addEventListener("mousemove",move);hit.addEventListener("mouseleave",out);
      hit.addEventListener("touchstart",move,{passive:true});hit.addEventListener("touchmove",move,{passive:true});hit.addEventListener("touchend",function(){setTimeout(out,1800)},{passive:true});
    }
    draw();var t;window.addEventListener("resize",function(){clearTimeout(t);t=setTimeout(draw,120)});
  }

  var CFG=/*CHART*/null;
  if(CFG)chart("survey",CFG);

  // Only the public district key is included with these GA4 events.
  var guideKey = /*GUIDE*/null;
  function guideAction(name) {
    if (!guideKey || typeof window.gtag !== "function") return;
    try {
      window.gtag("event", name, {send_to: "G-EQTMWCMP8Y", guide: guideKey});
    } catch (err) { /* Analytics must not interrupt the guide. */ }
  }

  function watchForReturn() {
    // A flag on just this entry covers Back without the page cache. Avoid
    // pushState/replaceState, which GA4 can interpret as another page view.
    var marker = "outside-support:guide-outbound";
    var pending = false, away = false, timer;
    function markEntry(outbound) {
      try {
        var nav = window.navigation;
        if (!nav || !nav.currentEntry) return false;
        var state = nav.currentEntry.getState();
        if (outbound && state == null) nav.updateCurrentEntry({state: marker});
        if (!outbound && state === marker) nav.updateCurrentEntry({state: null});
        return state === marker;
      } catch (err) { return false; } // In-memory detection still works.
    }
    function cancel() {
      clearTimeout(timer);
      pending = false;
      markEntry(false);
    }
    function follow(event) {
      if (pending) cancel();
      if (event.defaultPrevented || !event.isTrusted || event.altKey ||
          (event.type === "click" ? event.button !== 0 : event.button !== 1)) return;
      var link = event.target.closest("a[href]");
      if (!link || link.hasAttribute("download") || !/^https?:$/.test(link.protocol) ||
          link.origin === location.origin || /^(www\.)?outsidesupport\.org$/.test(link.hostname)) return;
      pending = true;
      // Ignore clicks that never hide the guide, e.g. a file saved in place.
      timer = setTimeout(cancel, 5000);
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
          (!link.target || link.target === "_self")) {
        markEntry(true);
      }
    }
    function leave() {
      if (!pending) return;
      clearTimeout(timer);
      pending = false;
      away = true;
    }
    function resume() {
      if (!away || document.visibilityState !== "visible") return;
      away = false;
      markEntry(false);
      guideAction("guide_return_after_click");
    }
    try {
      if (markEntry(false)) {
        var nav = performance.getEntriesByType("navigation")[0];
        away = !!nav && nav.type === "back_forward";
      }
    } catch (err) { /* Skip uncached returns if navigation timing is unavailable. */ }
    document.addEventListener("click", follow);
    document.addEventListener("auxclick", follow);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") leave();
      else resume();
    });
  }
  if (guideKey && typeof window.gtag === "function") watchForReturn();

  document.querySelectorAll("[data-copy]").forEach(function (button) {
    var label = button.textContent, resetTimer;
    button.addEventListener("click", async function () {
      var template = document.getElementById(button.getAttribute("data-copy"));
      try {
        await navigator.clipboard.writeText(template.textContent);
      } catch (err) { return; }
      guideAction("guide_sample_email_copy");
      clearTimeout(resetTimer);
      button.textContent = "Copied";
      resetTimer = setTimeout(function () { button.textContent = label; }, 1600);
    });
  });
})();
