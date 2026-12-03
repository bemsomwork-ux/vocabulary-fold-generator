(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.FoldRenderer=api;})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const MM=25.4/72, WIDTH=297,HEIGHT=210,PANEL=59.4;
  const INK='#202020',MUTED='#626262',RULE='#b7b7b7';
  let fonts;
  function decode(s){const b=typeof root.atob==='function'?root.atob(s):Buffer.from(s,'base64').toString('binary');return Uint8Array.from(b,c=>c.charCodeAt(0)).buffer;}
  function getFonts(){
    if(!fonts){
      if(!root.opentype||!root.LABEL_FONT_BASE64||!root.FOLD_LATIN_REGULAR_BASE64||!root.FOLD_LATIN_BOLD_BASE64)throw new Error('字体组件未加载完整，请重新打开完整的HTML文件。');
      fonts={cjk:root.opentype.parse(decode(root.LABEL_FONT_BASE64)),english:root.opentype.parse(decode(root.FOLD_LATIN_BOLD_BASE64)),ipa:root.opentype.parse(decode(root.FOLD_LATIN_REGULAR_BASE64))};
    }return fonts;
  }
  function font(role){return getFonts()[role==='number'?'ipa':role]||getFonts().cjk;}
  function width(value,role,size){return font(role).getAdvanceWidth(value,size*MM,{kerning:true});}
  function glyphs(value,role,entry){for(const ch of value)if(!font(role).charToGlyphIndex(ch)&&!/^\s$/.test(ch))throw new Error(`第${entry?.row||'?'}行包含暂不支持的字符「${ch}」，请检查${role==='ipa'?'音标':'词条'}。`);}
  function wrap(value,role,size,available,wordWise){
    const tokens=wordWise?value.split(/\s+/):Array.from(value);const lines=[];let current='';
    for(const t of tokens){if(width(t,role,size)>available+.01)return null;const candidate=current+(wordWise&&current?' ':'')+t;
      if(current&&width(candidate,role,size)>available+.01){lines.push(current);current=t;}else current=candidate;
    }if(current)lines.push(current);return lines.length?lines:[''];
  }
  function block(lines,role,size){
    const bounds=lines.map(v=>font(role).getPath(v,0,0,size*MM).getBoundingBox());
    const heights=bounds.map(b=>b.y2-b.y1);return {lines,role,size,bounds,height:heights.reduce((a,b)=>a+b,0)+Math.max(0,lines.length-1)*1.5};
  }
  function fit(value,role,start,min,available,maxLines,entry){
    if(!value)return null;glyphs(value,role,entry);
    for(let size=start;size>=min;size-=.5){const lines=wrap(value,role,size,available,role==='english'||role==='ipa');if(lines&&lines.length<=maxLines)return block(lines,role,size);}
    throw new Error(`第${entry?.row||'?'}行${role==='english'?'英文':role==='ipa'?'音标':'中文'}过长，无法清晰放入五栏，请缩短内容或拆分词组。`);
  }
  function measureEntry(entry,maxEnglish,showIpa){
    if(!entry)return {empty:true,minHeight:14,writingSets:1};
    const english=fit(entry.english,'english',maxEnglish,12.5,37.4,3,entry);
    const ipa=showIpa&&entry.ipa?fit(entry.ipa,'ipa',10.3,8.3,37.4,3,entry):null;
    const chinese=fit(entry.chinese,'cjk',14,10,47.4,3,entry);
    const writingSets=Math.min(3,english.lines.length);
    const inkHeight=english.height+(ipa?ipa.height+2.4:0);
    const writingHeight=writingSets===1?10.2:writingSets*6.6+(writingSets-1)*2;
    return {entry,english,ipa,chinese,inkHeight,writingSets,minHeight:Math.max(inkHeight+5,chinese.height+5,writingHeight+5,14)};
  }
  function layout(group,settings={}){
    const capacity=Number(settings.capacity||8),showIpa=settings.showIpa!==false;
    if(![6,8,10,12].includes(capacity))throw new Error('每页词数请选择6、8、10或12。');
    if(!group||!group.entries?.length||group.entries.length>capacity)throw new Error('当前词组与每页词数不匹配。');
    let measured;
    for(const maxSize of [20.5,18.5,16.5,14.5]){
      measured=Array.from({length:capacity},(_,i)=>measureEntry(group.entries[i],maxSize,showIpa));
      if(measured.reduce((sum,m)=>sum+m.minHeight,0)<=176+.01)break;
    }
    const totalMinimum=measured.reduce((sum,m)=>sum+m.minHeight,0);
    if(totalMinimum>176+.01)throw new Error(`内容编号 ${group.id} 的长词组较多，当前每页${capacity}条放不下，请改为每页6条；有固定编号时请在Excel中拆成不同组。`);
    const spare=(176-totalMinimum)/capacity;
    const scene={width:WIDTH,height:HEIGHT,id:group.id,texts:[],lines:[],rects:[],rows:[]};
    const addText=(value,x,y,size=9.2,role='cjk',color=INK,align='left')=>{
      glyphs(value,role);const w=width(value,role,size);const left=x-(align==='right'?w:align==='center'?w/2:0);
      scene.texts.push({value,x:left,y,size,role,color});
    };
    const addLine=(x1,y1,x2,y2,dash=false,color=RULE,weight=.16)=>scene.lines.push({x1,y1,x2,y2,dash,color,weight});
    const addRect=(x,y,w,h,fill=null,color=MUTED,weight=.18)=>scene.rects.push({x,y,w,h,fill,color,weight});
    addText('复习记录',7,9.4);
    ['当天','次日','第3天','第7天','第14天'].forEach((v,i)=>{const x=[34,74,116,159,204][i];addRect(x,6.8,2.8,2.8);addText(v,x+4.5,9.4,9);});
    addText(`内容编号 ${group.id}`,290,9.4,9.2,'cjk',MUTED,'right');
    const headers=['英文原词','中文释义','英文默写①','中文默写','英文默写②'];
    headers.forEach((v,i)=>{const x=Math.max(6,i*PANEL),right=Math.min(291,(i+1)*PANEL);addRect(x,15,right-x,10,'#f0f0f0','#f0f0f0',0);addText(v,i*PANEL+PANEL/2,21.8,12.5,'cjk',INK,'center');});
    function place(b,x,top,color=INK){if(!b)return;let y=top;b.lines.forEach((v,i)=>{const bounds=b.bounds[i];addText(v,x,y-bounds.y1,b.size,b.role,color);y+=bounds.y2-bounds.y1+1.5;});}
    let y=25;
    measured.forEach((m,i)=>{
      const h=m.minHeight+spare;
      const row={y,height:h,englishLines:m.english?.lines||[],writingSets:m.writingSets};scene.rows.push(row);
      if(!m.empty){
        addText(String(i+1).padStart(2,'0'),9,y+h/2+1,8.5,'number',MUTED);
        const top=y+(h-m.inkHeight)/2;place(m.english,17,top);place(m.ipa,17,top+m.english.height+2.4,MUTED);
        place(m.chinese,PANEL+6,y+(h-m.chinese.height)/2);
      }
      const sets=m.writingSets;const lineGap=sets===1?3.4:2.2;
      const guideH=sets*3*lineGap+(sets-1)*2;const guideTop=y+(h-guideH)/2;
      [2,4].forEach(col=>{for(let s=0;s<sets;s++){const top=guideTop+s*(3*lineGap+2);for(let j=0;j<4;j++)addLine(col*PANEL+5.5,top+j*lineGap,Math.min((col+1)*PANEL-5.5,287),top+j*lineGap,j===1);}});
      for(let s=0;s<sets;s++){const yy=guideTop+s*(3*lineGap+2)+3*lineGap;addLine(3*PANEL+5.5,yy,4*PANEL-5.5,yy);}
      y+=h;addLine(6,y,291,y);
    });
    addLine(6,15,291,15,false,MUTED,.21);addLine(6,25,291,25,false,MUTED,.21);
    addLine(6,15,6,201,false,MUTED,.21);addLine(291,15,291,201,false,MUTED,.21);addLine(6,201,291,201,false,MUTED,.21);
    for(let k=1;k<5;k++)addLine(k*PANEL,15,k*PANEL,201,true,MUTED,.21);
    return scene;
  }
  function pathFor(t){return font(t.role).getPath(t.value,t.x,t.y,t.size*MM,{kerning:true});}
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function renderSvg(scene){
    const rects=scene.rects.map(r=>`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${r.fill||'none'}" stroke="${r.color}" stroke-width="${r.weight}"/>`).join('');
    const lines=scene.lines.map(l=>`<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.color}" stroke-width="${l.weight}"${l.dash?' stroke-dasharray="0.7 0.6"':''}/>`).join('');
    const paths=scene.texts.map(t=>`<path fill="${t.color}" d="${pathFor(t).toPathData(3)}"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" role="img" aria-label="内容编号 ${escape(scene.id)} 的五栏折页"><title>${escape(scene.texts.map(t=>t.value).join(' '))}</title><rect width="297" height="210" fill="white"/>${rects}${lines}${paths}</svg>`;
  }
  function pdfPath(pdf,path){
    const operations=[];let x=0,y=0;
    for(const p of path.commands){
      if(p.type==='M'||p.type==='L')operations.push({op:p.type==='M'?'m':'l',c:[p.x,p.y]});
      else if(p.type==='C')operations.push({op:'c',c:[p.x1,p.y1,p.x2,p.y2,p.x,p.y]});
      else if(p.type==='Q')operations.push({op:'c',c:[x+2/3*(p.x1-x),y+2/3*(p.y1-y),p.x+2/3*(p.x1-p.x),p.y+2/3*(p.y1-p.y),p.x,p.y]});
      else if(p.type==='Z')operations.push({op:'h',c:[]});
      if(p.x!=null){x=p.x;y=p.y;}
    }if(operations.length){pdf.path(operations);pdf.fill();}
  }
  async function createPdf(groups,settings={},progress){
    if(!groups?.length)throw new Error('没有可导出的词组。');
    if(!root.jspdf?.jsPDF)throw new Error('PDF组件未加载。');
    const scenes=groups.map(g=>layout(g,settings));
    const pdf=new root.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true,precision:4});
    pdf.setProperties({title:'五栏连续折页',subject:`内容编号 ${groups.map(g=>g.id).join(', ')}`,creator:'五栏折页生成器'});
    for(let i=0;i<scenes.length;i++){
      if(i)pdf.addPage('a4','landscape');const scene=scenes[i];
      for(const r of scene.rects){pdf.setLineWidth(r.weight);pdf.setDrawColor(r.color);if(r.fill)pdf.setFillColor(r.fill);pdf.rect(r.x,r.y,r.w,r.h,r.fill?'FD':'S');}
      for(const l of scene.lines){pdf.setLineWidth(l.weight);pdf.setDrawColor(l.color);pdf.setLineDashPattern(l.dash?[.7,.6]:[],0);pdf.line(l.x1,l.y1,l.x2,l.y2);}
      pdf.setLineDashPattern([],0);
      for(const t of scene.texts){pdf.setFillColor(t.color);pdfPath(pdf,pathFor(t));}
      progress?.({done:i+1,total:scenes.length});await new Promise(resolve=>setTimeout(resolve,0));
    }return pdf;
  }
  return {getFonts,layout,renderSvg,createPdf};
});
