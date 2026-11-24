import { icon, escapeHtml } from './icons.js';
import { demoGraph } from './routing.js';

export class CampusScene {
  constructor(container, catalog, index, onSelect, onStatus) {
    this.container = container;
    this.catalog = catalog;
    this.index = index;
    this.onSelect = onSelect;
    this.onStatus = onStatus;
    this.labelsHost = document.querySelector('#scene-labels');
    this.fallbackHost = document.querySelector('#map-fallback');
    this.selected = null;
    this.currentLocation = null;
    this.filter = 'all';
    this.mode = '3d';
    this.angle = 0;
    this.path = [];
    this.labels = new Map();
    this.disposed = false;
    this.fallbackZoom = 1;
    this.fallbackPan = { x:0, y:0 };
    this.fallbackDrag = null;
    this.suppressFallbackClick = null;
    this.makeFallback();
    this.bindFallbackPanning();
    this.makeLabels();
  }
  async init() {
    const T = window.THREE;
    if (!T) return this.fail('渲染库加载失败，已切换平面地图');
    try {
      this.scene = new T.Scene();
      this.scene.background = new T.Color('#edf0e6');
      this.camera = new T.OrthographicCamera(-400,400,300,-300,1,4000);
      this.renderer = new T.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'low-power' });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
      this.renderer.outputEncoding = T.sRGBEncoding;
      this.renderer.shadowMap.enabled = false;
      this.container.prepend(this.renderer.domElement);
      this.controls = new T.OrbitControls(this.camera,this.renderer.domElement);
      this.controls.enableRotate = false;
      this.controls.enableDamping = false;
      this.controls.screenSpacePanning = true;
      this.controls.minZoom = .6;
      this.controls.maxZoom = 4;
      this.controls.mouseButtons.LEFT = T.MOUSE.PAN;
      this.controls.mouseButtons.RIGHT = T.MOUSE.PAN;
      this.controls.touches.ONE = T.TOUCH.PAN;
      this.controls.touches.TWO = T.TOUCH.DOLLY_PAN;
      this.controls.addEventListener('change',() => this.render());
      this.scene.add(new T.HemisphereLight('#ffffff','#a1ad8b',.95));
      const light = new T.DirectionalLight('#fff7e7',.85);
      light.position.set(-250,500,350);
      this.scene.add(light);
      this.raycaster = new T.Raycaster();
      this.pointer = new T.Vector2();
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
      this.reset();
      this.renderer.domElement.addEventListener('webglcontextlost',event => {
        event.preventDefault();
        this.fail('图形上下文不可用，已切换平面地图');
      });
      this.renderer.domElement.addEventListener('pointerdown',event => { this.down = [event.clientX,event.clientY]; });
      this.renderer.domElement.addEventListener('pointerup',event => {
        if (!this.down || Math.hypot(event.clientX-this.down[0],event.clientY-this.down[1]) > 5) return;
        this.pick(event);
      });
      this.container.addEventListener('keydown',event => {
        if (event.target !== this.container) return;
        const moves = { ArrowLeft:[-30,0],ArrowRight:[30,0],ArrowUp:[0,-30],ArrowDown:[0,30] };
        if (this.mode==='2d') {
          if (moves[event.key]) { event.preventDefault(); this.panFallback(...moves[event.key]); }
          if (event.key === '+' || event.key === '=') { event.preventDefault(); this.zoom(1.2); }
          if (event.key === '-') { event.preventDefault(); this.zoom(1/1.2); }
          return;
        }
        if(!this.camera)return;
        if (moves[event.key]) {
          event.preventDefault();
          const [x,z] = moves[event.key].map(value=>value/2);
          this.camera.position.x += x; this.camera.position.z += z;
          this.controls.target.x += x; this.controls.target.z += z;
          this.controls.update(); this.render();
        }
        if (event.key === '+' || event.key === '=') { event.preventDefault(); this.zoom(1.2); }
        if (event.key === '-') { event.preventDefault(); this.zoom(1/1.2); }
      });
      await new Promise((resolve,reject) => new T.GLTFLoader().load('./assets/campus.glb', gltf => {
        this.model = gltf.scene;
        this.prepareModel();
        this.scene.add(this.model);
        this.select(this.selected,false);
        this.setCurrentLocation(this.currentLocation);
        this.setFilter(this.filter);
        this.setMode(this.mode);
        this.render();
        resolve();
      }, event => {
        if (event.total) document.querySelector('#loading-progress').textContent = `本地校园模型 · ${Math.round(event.loaded/event.total*100)}%`;
      }, reject));
      document.querySelector('#model-loading').hidden = true;
      this.onStatus('ready');
      this.render();
    } catch(error) {
      console.warn('Campus model unavailable:',error.message);
      this.fail('模型暂时无法加载，地点列表和平面地图仍可使用');
    }
  }
  prepareModel() {
    const T = window.THREE;
    const materialCache = new Map();
    this.poiMeshes = new Map(this.catalog.map(place => [place.id,[]]));
    this.model.traverse(object => {
      if (!object.isMesh) return;
      let parent = object, poi = null;
      while (parent && !poi) {
        poi = this.catalog.find(place => place.modelRefs.includes(parent.name));
        parent = parent.parent;
      }
      object.userData.poiId = poi?.id;
      if (poi) this.poiMeshes.get(poi.id).push(object);
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const replacements = materials.map(material => {
        if (materialCache.has(material.uuid)) return materialCache.get(material.uuid);
        const copy = material.clone();
        const hsl = {};
        copy.color.getHSL(hsl);
        if (hsl.s < .12 && hsl.l > .6) copy.color.set('#e9e9df');
        else if (hsl.h > .19 && hsl.h < .47 && hsl.s > .2) copy.color.set(hsl.l < .26 ? '#78976d' : '#b8c9a1');
        else if (hsl.h > .48 && hsl.h < .75 && hsl.s > .12) copy.color.set('#819d9b');
        else if (hsl.h < .12 && hsl.s > .15) copy.color.set(hsl.l < .3 ? '#aa927a' : '#ceb895');
        if (copy.color.getHex() !== material.color.getHex()) copy.color.convertSRGBToLinear();
        if (material.name === 'MAT_场地草地') copy.color.set('#d3debf').convertSRGBToLinear();
        if (material.name === 'MAT_球场草皮') copy.color.set('#a4bc89').convertSRGBToLinear();
        if (material.name === 'MAT_跑道橡胶') copy.color.set('#c8a987').convertSRGBToLinear();
        if (copy.roughness !== undefined) copy.roughness = .92;
        if (copy.metalness !== undefined) copy.metalness = 0;
        materialCache.set(material.uuid,copy);
        return copy;
      });
      object.material = Array.isArray(object.material) ? replacements : replacements[0];
      object.castShadow = false;
      object.receiveShadow = false;
      if (/楼名_/.test(object.name)) object.visible = false;
    });
    const ringGeometry = new T.RingGeometry(8,10,48);
    this.marker = new T.Mesh(ringGeometry,new T.MeshBasicMaterial({color:'#216453',transparent:true,opacity:.85,depthTest:false,side:T.DoubleSide}));
    this.marker.rotation.x = -Math.PI/2;
    this.marker.renderOrder = 5;
    this.marker.visible = false;
    this.scene.add(this.marker);
  }
  makeLabels() {
    for (const place of this.catalog) {
      const button = document.createElement('button');
      button.className = 'map-label';
      button.setAttribute('aria-label',`查看${place.name}`);
      button.innerHTML = `${icon(place.icon)}<span>${escapeHtml(place.name)}</span>`;
      button.addEventListener('click',event => { event.stopPropagation(); this.onSelect(place.id); });
      this.labelsHost.append(button);
      this.labels.set(place.id,button);
    }
    this.currentLocationMarker=document.createElement('div');
    this.currentLocationMarker.id='current-location-marker';
    this.currentLocationMarker.className='current-location-marker';
    this.currentLocationMarker.hidden=true;
    this.labelsHost.append(this.currentLocationMarker);
  }
  makeFallback() {
    const groundBounds = { x:-270,z:-190,width:580,height:440 };
    const roads = demoGraph.edges.map(edge => {
      const a = demoGraph.nodes.find(node => node.id === edge.from).position;
      const b = demoGraph.nodes.find(node => node.id === edge.to).position;
      return `<path class="fallback-road" d="M${a[0]} ${a[2]}L${b[0]} ${b[2]}"/>`;
    }).join('');
    const buildings = this.catalog.filter(p => !p.signageOnly && p.category !== 'gate' && p.id !== 'track').map(place => {
      const {min,max} = place.bounds;
      return `<rect class="fallback-building" data-building="${place.id}" x="${min[0]}" y="${min[2]}" width="${max[0]-min[0]}" height="${max[2]-min[2]}" rx="2"/>`;
    }).join('');
    const labels = this.catalog.filter(p => p.priority < 19).map(place => `<g class="fallback-poi" data-poi="${place.id}" role="button" tabindex="0" aria-label="查看${escapeHtml(place.name)}"><circle class="fallback-poi-hit" cx="${place.position[0]}" cy="${place.position[2]}" r="22"/><circle class="fallback-poi-dot" cx="${place.position[0]}" cy="${place.position[2]}" r="4"/><text class="fallback-label" x="${place.position[0]}" y="${place.position[2]-11}" text-anchor="middle">${escapeHtml(place.name)}</text></g>`).join('');
    this.fallbackHost.innerHTML = `<svg viewBox="${groundBounds.x} ${groundBounds.z} ${groundBounds.width} ${groundBounds.height}" aria-label="按模型坐标绘制的校园平面图，道路为示意" role="img"><rect x="-254" y="-182" width="529" height="402" rx="7" fill="#e2e9d8" stroke="#cbd6be"/>${roads}<rect x="-31" y="35" width="92" height="120" rx="40" fill="#e5d4b8"/><rect x="-22" y="45" width="74" height="100" rx="30" fill="#bdd1a1"/>${buildings}<path id="fallback-route" class="fallback-route"/><path id="fallback-active-route" class="fallback-active-route"/><g id="fallback-current-location" class="fallback-current-location" hidden><circle r="8"/><circle r="3"/><text y="-13" text-anchor="middle">我在这里</text></g>${labels}</svg>`;
    this.fallbackSvg=this.fallbackHost.querySelector('svg');
    this.fallbackHost.querySelectorAll('[data-poi]').forEach(node => {
      node.addEventListener('click',() => this.onSelect(node.dataset.poi));
      node.addEventListener('keydown',event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.onSelect(node.dataset.poi); } });
    });
  }
  bindFallbackPanning() {
    const host=this.fallbackHost;
    host.addEventListener('pointerdown',event=>{
      if(this.mode!=='2d'||!event.isPrimary||event.button!==0)return;
      this.suppressFallbackClick=null;
      this.fallbackDrag={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
    });
    host.addEventListener('pointermove',event=>{
      const drag=this.fallbackDrag;
      if(!drag||drag.id!==event.pointerId)return;
      if(!drag.moved&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4){
        drag.moved=true;
        host.classList.add('is-panning');
        host.setPointerCapture(event.pointerId);
      }
      if(!drag.moved)return;
      this.panFallback(event.clientX-drag.x,event.clientY-drag.y);
      drag.x=event.clientX;drag.y=event.clientY;
    });
    const finish=event=>{
      const drag=this.fallbackDrag;
      if(!drag||drag.id!==event.pointerId)return;
      if(drag.moved&&event.type==='pointerup')this.suppressFallbackClick=event.pointerId;
      this.fallbackDrag=null;
      host.classList.remove('is-panning');
      if(host.hasPointerCapture(event.pointerId))host.releasePointerCapture(event.pointerId);
    };
    host.addEventListener('pointerup',finish);
    host.addEventListener('pointercancel',finish);
    host.addEventListener('pointerleave',()=>{
      if(this.fallbackDrag&&!this.fallbackDrag.moved)this.fallbackDrag=null;
    });
    host.addEventListener('click',event=>{
      if(this.suppressFallbackClick!==event.pointerId)return;
      event.preventDefault();event.stopPropagation();this.suppressFallbackClick=null;
    },true);
  }
  renderFallbackView() {
    const svg=this.fallbackSvg;
    if(!svg)return;
    const maxX=Math.max(0,(svg.clientWidth*this.fallbackZoom-this.fallbackHost.clientWidth)/2);
    const maxY=Math.max(0,(svg.clientHeight*this.fallbackZoom-this.fallbackHost.clientHeight)/2);
    this.fallbackPan.x=Math.max(-maxX,Math.min(maxX,this.fallbackPan.x));
    this.fallbackPan.y=Math.max(-maxY,Math.min(maxY,this.fallbackPan.y));
    svg.style.transform=this.fallbackZoom===1&&this.fallbackPan.x===0&&this.fallbackPan.y===0?'':`translate(${this.fallbackPan.x}px, ${this.fallbackPan.y}px) scale(${this.fallbackZoom})`;
  }
  panFallback(x,y) {
    if(this.mode!=='2d')return;
    this.fallbackPan.x+=x;this.fallbackPan.y+=y;
    this.renderFallbackView();
  }
  resetFallbackView() {
    this.fallbackZoom=1;this.fallbackPan={x:0,y:0};
    this.renderFallbackView();
  }
  updateLabels() {
    if (!this.camera || this.mode !== '3d') return;
    const T = window.THREE;
    const width = this.container.clientWidth, height = this.container.clientHeight;
    const occupied = [];
    const compact = width < 700;
    const current=this.catalog.find(place=>place.id===this.currentLocation);
    if(this.currentLocationMarker) {
      this.currentLocationMarker.hidden=true;
      if(current) {
        const position=new T.Vector3(current.position[0],Math.max(current.bounds.max[1]+6,8),current.position[2]).project(this.camera);
        const x=(position.x*.5+.5)*width,y=(-position.y*.5+.5)*height;
        this.currentLocationMarker.textContent=`我在这里 · ${current.name}`;
        this.currentLocationMarker.hidden=position.z < -1 || position.z > 1 || x < 70 || x > width-70 || y < 170 || y > height-45;
        if(!this.currentLocationMarker.hidden) {
          this.currentLocationMarker.style.left=`${x}px`;this.currentLocationMarker.style.top=`${y}px`;
          occupied.push({x:x-75,y:y-28,w:150,h:28});
        }
      }
    }
    const ordered = [...this.catalog].sort((a,b) => Number(b.id===this.selected)-Number(a.id===this.selected) || a.priority-b.priority);
    for (const place of ordered) {
      const label = this.labels.get(place.id);
      const visible = (!place.signageOnly || place.id===this.selected) && place.id!==this.currentLocation && (this.filter==='all' || this.filter===place.category || place.id===this.selected) && (place.priority < (compact ? 12:19) || this.camera.zoom>1.6 || this.filter!=='all' || place.id===this.selected);
      if (!visible) { label.hidden = true; continue; }
      const position = new T.Vector3(place.position[0],Math.max(place.bounds.max[1]+6,8),place.position[2]).project(this.camera);
      const x = (position.x*.5+.5)*width, y=(-position.y*.5+.5)*height;
      const box = {x:x-44,y:y-29,w:88,h:34};
      const collision = occupied.some(other => box.x<other.x+other.w && box.x+box.w>other.x && box.y<other.y+other.h && box.y+box.h>other.y);
      label.hidden = position.z < -1 || position.z > 1 || x<30 || x>width-30 || y<135 || y>height-40 || (collision && place.id!==this.selected);
      if (!label.hidden) {
        label.style.left = `${x}px`; label.style.top = `${y}px`;
        occupied.push(box);
      }
    }
  }
  resize() {
    if (!this.renderer) return;
    const width=this.container.clientWidth,height=this.container.clientHeight;
    if (!width || !height) return;
    const half = width < 550 ? 360 : 305;
    this.camera.left = -half*width/height;
    this.camera.right = half*width/height;
    this.camera.top=half; this.camera.bottom=-half;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width,height);
    if(this.mode==='2d')this.renderFallbackView();
    this.render();
  }
  render() {
    if (!this.renderer || this.mode !== '3d' || this.disposed) return;
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene,this.camera);
    this.updateLabels();
  }
  reset() {
    this.resetFallbackView();
    if (!this.camera) return;
    this.angle=0;
    this.camera.position.set(400,650,740);
    this.controls.target.set(0,0,15);
    this.camera.zoom=this.container.clientWidth<550 ? .7 : 1;
    this.camera.updateProjectionMatrix();
    this.controls.update(); this.resize();
  }
  zoom(factor) {
    if (this.mode==='2d') {
      this.fallbackZoom=Math.max(.8,Math.min(2,(this.fallbackZoom||1)*factor));
      this.renderFallbackView();
      return;
    }
    if (!this.camera) return;
    this.camera.zoom=Math.max(.6,Math.min(4,this.camera.zoom*factor));
    this.camera.updateProjectionMatrix();this.render();
  }
  rotate() {
    if (!this.camera || this.mode==='2d') return;
    this.angle=(this.angle+1)%4;
    const angle=this.angle*Math.PI/2;
    const target=this.controls.target;
    this.camera.position.set(target.x+Math.cos(angle)*400-Math.sin(angle)*725,650,target.z+Math.sin(angle)*400+Math.cos(angle)*725);
    this.controls.update();this.render();
  }
  focus(place) {
    if (!this.camera || this.mode!=='3d') return;
    const target=this.controls.target;
    const position=new window.THREE.Vector3(...place.position);
    const offset=this.camera.position.clone().sub(target);
    target.copy(position);
    this.camera.position.copy(position).add(offset);
    this.camera.zoom=this.container.clientWidth<600 ? 1.1 : 1.45;
    this.camera.updateProjectionMatrix();this.controls.update();this.render();
  }
  select(id, focus=true) {
    this.selected=id;
    for (const [poiId,label] of this.labels) {
      label.classList.toggle('selected',poiId===id);
      label.setAttribute('aria-pressed',String(poiId===id));
    }
    this.fallbackHost.querySelectorAll('[data-building]').forEach(node => node.classList.toggle('selected',node.dataset.building===id));
    if (this.highlightMaterials) {
      for (const [mesh,original] of this.highlightMaterials) {
        const tinted=Array.isArray(mesh.material)?mesh.material:[mesh.material];
        mesh.material=original;
        tinted.forEach(material=>material.dispose());
      }
    }
    this.highlightMaterials=[];
    const place=this.catalog.find(p=>p.id===id);
    if (place && this.model) {
      for (const mesh of this.poiMeshes.get(id)||[]) {
        const original=mesh.material;
        this.highlightMaterials.push([mesh,original]);
        const tinted=(Array.isArray(original)?original:[original]).map(material=>{
          const copy=material.clone();
          copy.color.lerp(new window.THREE.Color('#4f9982'),.4);
          return copy;
        });
        mesh.material=Array.isArray(original)?tinted:tinted[0];
      }
      this.marker.position.set(place.position[0],.6,place.position[2]);this.marker.visible=true;
      if (focus) this.focus(place);
    } else if (this.marker) this.marker.visible=false;
    this.render();
  }
  setCurrentLocation(id) {
    this.currentLocation=id;
    const place=this.catalog.find(item=>item.id===id);
    const fallback=this.fallbackHost.querySelector('#fallback-current-location');
    fallback.toggleAttribute('hidden', !place);
    if(place) {
      fallback.setAttribute('transform',`translate(${place.position[0]} ${place.position[2]})`);
      fallback.querySelector('text').textContent=`我在这里 · ${place.name}`;
    }
    this.render();
  }
  setFilter(category) {
    this.filter=category;
    this.fallbackHost.querySelectorAll('[data-poi]').forEach(node=>{
      const place=this.catalog.find(p=>p.id===node.dataset.poi);
      node.style.display=category==='all'||place.category===category?'':'none';
    });
    this.render();
  }
  get modelReady() {
    return Boolean(this.marker && this.renderer && !this.renderer.getContext().isContextLost());
  }
  setMode(mode) {
    this.mode=mode;
    const flat=mode==='2d';
    this.container.parentElement.dataset.mode=mode;
    this.fallbackHost.hidden=!flat;
    this.labelsHost.hidden=flat;
    if (this.renderer) this.renderer.domElement.hidden=flat;
    if (flat) { document.querySelector('#model-loading').hidden=true; this.renderFallbackView(); }
    this.render();
  }
  pick(event) {
    if (!this.model || this.mode!=='3d') return;
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);
    this.raycaster.setFromCamera(this.pointer,this.camera);
    const hit=this.raycaster.intersectObject(this.model,true).find(item=>{
      let node=item.object;
      while(node){if(!node.visible)return false;node=node.parent;}
      return item.object.userData.poiId;
    });
    if(hit) this.onSelect(hit.object.userData.poiId);
  }
  showRoute(nodes=[],activeSegment=null) {
    this.path=nodes.map(node=>node.position);
    this.fallbackHost.querySelector('#fallback-route').setAttribute('d',this.path.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[2]}`).join(' '));
    const segment=Number.isInteger(activeSegment)&&activeSegment>=0&&activeSegment<this.path.length-1?activeSegment:-1;
    const activePath=segment>=0?this.path.slice(segment,segment+2):[];
    this.fallbackHost.querySelector('#fallback-active-route').setAttribute('d',activePath.map((p,i)=>`${i?'L':'M'}${p[0]} ${p[2]}`).join(' '));
    if(!this.scene) return;
    if(this.routeGroup) {
      this.scene.remove(this.routeGroup);
      this.routeGroup.traverse(object=>{object.geometry?.dispose();object.material?.dispose();});
    }
    const T=window.THREE;
    this.routeGroup=new T.Group();
    for(let i=0;i<this.path.length-1;i++) {
      const a=new T.Vector3(...this.path[i]),b=new T.Vector3(...this.path[i+1]);
      a.y=1.2;b.y=1.2;
      const length=a.distanceTo(b);
      if(!length) continue;
      const active=i===segment;
      const radius=active?2.5:1.4;
      const mesh=new T.Mesh(new T.CylinderGeometry(radius,radius,length,8),new T.MeshBasicMaterial({color:active?'#216453':'#bc8740',depthTest:false,transparent:true,opacity:.95}));
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.sub(a).normalize());
      mesh.renderOrder=7;
      this.routeGroup.add(mesh);
    }
    const active=Boolean(segment>=0);
    for(const [i,p] of this.path.entries()) {
      if(i!==0 && i!==this.path.length-1 && i!==segment && i!==segment+1) continue;
      const dot=new T.Mesh(new T.SphereGeometry(active?3.5:2.8,12,10),new T.MeshBasicMaterial({color:i===0||i===segment?'#216453':'#bc8740',depthTest:false}));
      dot.position.set(p[0],2,p[2]);dot.renderOrder=8;this.routeGroup.add(dot);
    }
    this.scene.add(this.routeGroup);this.render();
  }
  fail(message) {
    this.setMode('2d');
    this.onStatus('fallback',message);
  }
}
