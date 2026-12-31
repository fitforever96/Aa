/* Decode one reference page on this device, without OCR or uploads. Callers decide
   whether to keep the resulting picture in memory. Only JPEG pixels are returned.
   PDF.js is optional and loads from the included plan-vendor.js on first PDF use. */
(function(root){
  'use strict';
  const MAX_EDGE=1800, MAX_BYTES=25*1024*1024;
  const badImage='Could not read that photo. Try a JPG, PNG or WebP export.';
  const badPDF='Could not render this PDF. Try an unlocked copy or export the page as PNG.';
  class ReadError extends Error {}
  let modulePromise;
  async function loadPDF() {
    if(!root.PlanPDFModules&&root.loadPart)await root.loadPart('plan.js','PlanPDFModules');
    if(!root.PlanPDFModules || !root.DecompressionStream) {
      throw new ReadError('This browser or build cannot read PDFs. Use a recent desktop browser with the complete app or choose a PNG.');
    }
    async function unpack(key) {
      const raw=atob(root.PlanPDFModules[key]);
      const bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Blob([await new Response(stream).arrayBuffer()],{type:'text/javascript'});
    }
    const [main,worker]=await Promise.all([unpack('pdf'),unpack('pdf.worker')]);
    const url=URL.createObjectURL(main);
    try{
      const pdf=await import(url);
      // Shared across document workers until the tab is closed.
      pdf.GlobalWorkerOptions.workerSrc=URL.createObjectURL(worker);
      return pdf;
    }finally{URL.revokeObjectURL(url);}
  }
  function target(w,h,image=false){
    if(![w,h].every(n=>Number.isFinite(n)&&n>0))throw new ReadError(image?badImage:badPDF);
    const scale=Math.min(image?1:Infinity,MAX_EDGE/Math.max(w,h));
    const canvas=document.createElement('canvas');
    const size=n=>Math.max(1,Math.min(MAX_EDGE,Math.ceil(n*scale-1e-8)));
    canvas.width=size(w);canvas.height=size(h);
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    return {canvas,ctx,scale};
  }
  function result(canvas,pages){
    const url=canvas.toDataURL('image/jpeg',.96);
    if(!url.startsWith('data:image/jpeg;base64,'))throw new ReadError('Cannot save the plan preview in this browser.');
    return {url,width:canvas.width,height:canvas.height,pages};
  }
  async function pdfPage(file,n){
    const api=await (modulePromise??=loadPDF().catch(e=>{modulePromise=null;throw e;}));
    const job=api.getDocument({
      data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
      useSystemFonts:true,stopAtErrors:true,isOffscreenCanvasSupported:false,
      useWasm:false,useWorkerFetch:false,enableXfa:false,enableHWA:false,
      maxImageSize:64000000
    });
    try {
      const doc=await job.promise;
      if(n>doc.numPages)throw new ReadError('This document has '+doc.numPages+(doc.numPages===1?' page.':' pages.'));
      const page=await doc.getPage(n);
      const full=page.getViewport({scale:1});
      const {canvas,ctx,scale}=target(full.width,full.height);
      const viewport=page.getViewport({scale});
      await page.render({canvasContext:ctx,viewport,background:'rgb(255,255,255)'}).promise;
      const out=result(canvas,doc.numPages);
      page.cleanup();
      return out;
    }finally{await job.destroy();}
  }
  async function raster(file) {
    const src=URL.createObjectURL(file);
    try {
      const image=new Image();
      image.src=src;
      await image.decode();
      const {canvas,ctx}=target(image.naturalWidth,image.naturalHeight,true);
      ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      return result(canvas,1);
    }finally{URL.revokeObjectURL(src);}
  }
  async function read(file,pageNumber=1){
    if(!file||!Number.isFinite(file.size)||!file.size||typeof file.slice!=='function')throw new ReadError('Choose a nonempty plan file.');
    if(file.size>MAX_BYTES)throw new ReadError('Choose a plan of 25 MB or less.');
    if(!Number.isSafeInteger(pageNumber)||pageNumber<1)throw new ReadError('Enter a whole page number starting at 1.');
    const head=String.fromCharCode(...new Uint8Array(await file.slice(0,1024).arrayBuffer()));
    const pdf=head.includes('%PDF-');
    const image=head.startsWith('\xff\xd8\xff')||head.startsWith('\x89PNG\r\n\x1a\n')||
      (head.startsWith('RIFF')&&head.slice(8,12)==='WEBP')||
      (head.slice(4,8)==='ftyp'&&/^(avif|avis|heic|heix|heif|mif1)$/.test(head.slice(8,12)));
    if(!image&&!pdf)throw new ReadError('Choose a JPG, PNG, WebP or PDF plan.');
    if(image&&pageNumber!==1)throw new ReadError('An image has one page.');
    try{return await (image?raster(file):pdfPage(file,pageNumber));}
    catch(e){
      if(e instanceof ReadError)throw e;
      if(e?.name==='PasswordException')throw new ReadError('Choose an unlocked copy of this PDF.');
      throw new ReadError(pdf?badPDF:badImage);
    }
  }
  root.PlanImage=Object.freeze({read});
})(globalThis);
