// ======= Basic state =======
const svg = document.getElementById('stage');
const resultEl = document.getElementById('result');
const stackView = document.getElementById('stack-view');
const logEl = document.getElementById('log');
const transList = document.getElementById('trans-list');
const acceptModeSel = document.getElementById('accept-mode');
const z0Input = document.getElementById('z0-input');

const modes = {
  ADD_STATE: 'add-state',
  ADD_TRANS: 'add-trans',
  SET_START: 'set-start',
  TOGGLE_ACCEPT: 'toggle-accept',
  MOVE: 'move'
};
let mode = modes.ADD_STATE;

let nextId = 0;
const states = [];  // {id, x, y, accept:boolean, g, circle, label}
let startStateId = null;
let z0 = z0Input.value || 'Z'; // bottom-of-stack symbol
const transitions = []; // {from, to, input, top, push, path, label}

const buttons = {
  addState: document.getElementById('mode-add-state'),
  addTrans: document.getElementById('mode-add-trans'),
  setStart: document.getElementById('mode-set-start'),
  toggleAccept: document.getElementById('mode-toggle-accept'),
  move: document.getElementById('mode-move')
};

// Arrow defs
const defs = document.createElementNS('http://www.w3.org/2000/svg','defs');
defs.innerHTML = `
  <marker id="arrow" markerWidth="10" markerHeight="8" refX="10" refY="4" orient="auto-start-reverse">
    <path d="M0,0 L10,4 L0,8 z"></path>
  </marker>
`;
svg.appendChild(defs);

// ======= Helpers =======
const EPS = 'ε';
const R = 28; // state radius

function setMode(newMode){
  mode = newMode;
  for (const [key, btn] of Object.entries(buttons)) btn.classList.remove('active');
  if (newMode === modes.ADD_STATE) buttons.addState.classList.add('active');
  if (newMode === modes.ADD_TRANS) buttons.addTrans.classList.add('active');
  if (newMode === modes.SET_START) buttons.setStart.classList.add('active');
  if (newMode === modes.TOGGLE_ACCEPT) buttons.toggleAccept.classList.add('active');
  if (newMode === modes.MOVE) buttons.move.classList.add('active');
}

function stateById(id){ return states.find(s => s.id === id); }
function screenPoint(evt){
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX; pt.y = evt.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

function addLog(line){
  logEl.textContent += line + '\n';
  logEl.scrollTop = logEl.scrollHeight;
}

function refreshTransList(){
  transList.innerHTML = '';
  transitions.forEach(t => {
    const li = document.createElement('li');
    li.textContent = `q${t.from} → q${t.to} :  (${t.input}, ${t.top} → ${t.push || EPS})`;
    transList.appendChild(li);
  });
}

// ======= Drawing states & edges =======
function drawState(x,y){
  const id = nextId++;
  const g = document.createElementNS('http://www.w3.org/2000/svg','g');
  g.classList.add('state');
  g.dataset.id = id;

  const c = document.createElementNS('http://www.w3.org/2000/svg','circle');
  c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', R);
  g.appendChild(c);

  const inner = document.createElementNS('http://www.w3.org/2000/svg','circle');
  inner.setAttribute('cx', x); inner.setAttribute('cy', y); inner.setAttribute('r', R-6);
  inner.classList.add('inner');
  inner.style.opacity = 0;
  g.appendChild(inner);

  const label = document.createElementNS('http://www.w3.org/2000/svg','text');
  label.setAttribute('x', x); label.setAttribute('y', y+5);
  label.setAttribute('text-anchor','middle');
  label.textContent = `q${id}`;
  g.appendChild(label);

  // start arrow indicator
  const startPath = document.createElementNS('http://www.w3.org/2000/svg','path');
  startPath.setAttribute('d', `M ${x-(R+26)} ${y} Q ${x-(R+10)} ${y-10}, ${x-R} ${y}`);
  startPath.setAttribute('marker-end','url(#arrow)');
  startPath.style.display = 'none';
  startPath.style.stroke = '#111827';
  startPath.style.fill = 'none';
  g.appendChild(startPath);

  svg.appendChild(g);

  const st = { id, x, y, accept:false, g, circle:c, label, startPath };
  states.push(st);

  // interactions
  let drag = false, dragOff = {x:0,y:0};
  g.addEventListener('mousedown', e => {
    if (mode === modes.MOVE){
      drag = true;
      const p = screenPoint(e);
      dragOff.x = p.x - st.x; dragOff.y = p.y - st.y;
    }
    e.stopPropagation();
  });
  window.addEventListener('mousemove', e => {
    if (!drag) return;
    const p = screenPoint(e);
    st.x = p.x - dragOff.x; st.y = p.y - dragOff.y;
    c.setAttribute('cx', st.x); c.setAttribute('cy', st.y);
    inner.setAttribute('cx', st.x); inner.setAttribute('cy', st.y);
    label.setAttribute('x', st.x); label.setAttribute('y', st.y+5);
    st.startPath.setAttribute('d', `M ${st.x-(R+26)} ${st.y} Q ${st.x-(R+10)} ${st.y-10}, ${st.x-R} ${st.y}`);
    redrawEdges();
  });
  window.addEventListener('mouseup', ()=> drag=false);

  g.addEventListener('click', e => {
    const id = st.id;
    if (mode === modes.SET_START){
      setStart(id);
    } else if (mode === modes.TOGGLE_ACCEPT){
      toggleAccept(id);
    } else if (mode === modes.ADD_TRANS){
      handleAddTransitionClick(id);
    }
    e.stopPropagation();
  });

  return st;
}

function toggleAccept(id){
  const st = stateById(id);
  st.accept = !st.accept;
  st.g.classList.toggle('accept', st.accept);
}

function setStart(id){
  startStateId = id;
  states.forEach(s => s.startPath.style.display = 'none');
  stateById(id).startPath.style.display = 'block';
}

let pendingFrom = null;
function handleAddTransitionClick(id){
  if (pendingFrom == null){
    pendingFrom = id;
    addLog(`Select target state for transition from q${id}...`);
  } else {
    const from = pendingFrom, to = id;
    pendingFrom = null;
    openTransModal(from, to);
  }
}

function openTransModal(from, to){
  const dlg = document.getElementById('trans-modal');
  document.getElementById('trans-fromto').textContent = `q${from} → q${to}`;
  document.getElementById('tm-input').value = '';
  document.getElementById('tm-top').value = '';
  document.getElementById('tm-push').value = '';
  dlg.returnValue = '';
  dlg.showModal();

  document.getElementById('tm-save').onclick = (e) => {
    // Normalize fields
    const input = (document.getElementById('tm-input').value || '').trim() || EPS;
    const top   = (document.getElementById('tm-top').value || '').trim();
    const push  = (document.getElementById('tm-push').value || '').trim() || EPS;
    if (!top){
      alert('Stack top is required.');
      return;
    }
    addTransition({from, to, input, top, push});
    dlg.close();
  };
}

function addTransition(t){
  transitions.push(t);
  drawEdge(t);
  refreshTransList();
}

function edgePathPoints(a, b){
  // compute simple straight or slight curve for self-loop
  if (a.id === b.id){
    const x = a.x, y = a.y;
    const r = R+8;
    const p = `M ${x} ${y-R} q -24 -30, 0 -40 q 24 10, 0 40`;
    return { d: p, labelPos: {x: x-28, y: y-R-38} };
  } else {
    // from border of circles
    const dx = b.x - a.x, dy = b.y - a.y;
    const L = Math.hypot(dx,dy) || 1;
    const ux = dx/L, uy = dy/L;
    const sx = a.x + ux*R, sy = a.y + uy*R;
    const tx = b.x - ux*R, ty = b.y - uy*R;
    const mx = (sx+tx)/2, my = (sy+ty)/2 - 6; // small lift
    const d = `M ${sx} ${sy} Q ${mx} ${my}, ${tx} ${ty}`;
    return { d, labelPos: {x: mx, y: my-4} };
  }
}

function drawEdge(t){
  const from = stateById(t.from), to = stateById(t.to);
  const { d, labelPos } = edgePathPoints(from, to);

  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d', d);
  path.setAttribute('fill','none');
  path.setAttribute('stroke','#111827');
  path.setAttribute('marker-end','url(#arrow)');

  const label = document.createElementNS('http://www.w3.org/2000/svg','text');
  label.setAttribute('x', labelPos.x);
  label.setAttribute('y', labelPos.y);
  label.setAttribute('text-anchor','middle');
  label.setAttribute('class','edge-label');
  label.textContent = `(${t.input}, ${t.top} → ${t.push})`;

  svg.insertBefore(path, svg.firstChild); // keep edges under nodes
  svg.insertBefore(label, svg.firstChild);

  t.path = path; t.label = label;
}

function redrawEdges(){
  transitions.forEach(t => {
    const from = stateById(t.from), to = stateById(t.to);
    const { d, labelPos } = edgePathPoints(from, to);
    t.path.setAttribute('d', d);
    t.label.setAttribute('x', labelPos.x);
    t.label.setAttribute('y', labelPos.y);
  });
}

// ======= Interaction on stage =======
svg.addEventListener('click', (e)=>{
  if (mode !== modes.ADD_STATE) return;
  const p = screenPoint(e);
  // avoid clicking on a state to also create another
  if (e.target.closest('.state')) return;
  const st = drawState(p.x, p.y);
  if (states.length === 1) setStart(st.id);
});

document.getElementById('clear-btn').onclick = ()=>{
  // wipe
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  svg.appendChild(defs);
  states.length = 0; transitions.length = 0;
  nextId = 0; startStateId = null;
  pendingFrom = null;
  transList.innerHTML = '';
  stackView.textContent = '[ empty ]';
  resultEl.textContent = '';
  logEl.textContent = '';
};

// Toolbar mode buttons
buttons.addState.onclick = ()=> setMode(modes.ADD_STATE);
buttons.addTrans.onclick = ()=> setMode(modes.ADD_TRANS);
buttons.setStart.onclick = ()=> setMode(modes.SET_START);
buttons.toggleAccept.onclick = ()=> setMode(modes.TOGGLE_ACCEPT);
buttons.move.onclick = ()=> setMode(modes.MOVE);

setMode(modes.ADD_STATE);

// Config changes
z0Input.addEventListener('change', ()=> { z0 = z0Input.value || 'Z'; });

// ======= Simulation (nondeterministic PDA with BFS) =======
document.getElementById('simulate-btn').onclick = simulate;

function showStack(stack){
  stackView.textContent = stack.length ? stack.join('') : '[ empty ]';
}

function normalizeSym(s){
  const v = (s ?? '').trim();
  return v === '' || v === EPS ? EPS : v;
}

function simulate(){
  const input = document.getElementById('input-string').value || '';
  resultEl.textContent = '';
  resultEl.className = '';
  logEl.textContent = '';

  if (states.length === 0){ alert('Add at least one state.'); return; }
  if (startStateId == null){ alert('Set a start state.'); return; }

  const acceptMode = acceptModeSel.value; // 'final' | 'empty' | 'both'

  // Build transitions map for quick lookup
  const trans = transitions.map(t => ({
    from: t.from,
    to: t.to,
    input: normalizeSym(t.input),
    top: normalizeSym(t.top),
    push: normalizeSym(t.push)
  }));

  // BFS over configurations: (state, i, stackString)
  const startStack = [z0];
  const startCfg = { state: startStateId, i: 0, stack: startStack.slice() };

  const queue = [ startCfg ];
  const seen = new Set(); // to prevent infinite ε-cycles

  function key(cfg){
    return `${cfg.state}|${cfg.i}|${cfg.stack.join('')}`;
  }

  function acceptCheck(cfg){
    const inFinal = stateById(cfg.state)?.accept ?? false;
    const emptyStack = cfg.stack.length === 0 || (cfg.stack.length === 1 && cfg.stack[0] === '');
    if (acceptMode === 'final') return cfg.i === input.length && inFinal;
    if (acceptMode === 'empty') return cfg.i === input.length && emptyStack;
    return cfg.i === input.length && inFinal && emptyStack;
  }

  addLog(`Start at q${startStateId}, input="${input}", stack=[${startStack.join('')}]`);

  let accepted = false;

  while (queue.length && !accepted){
    const cfg = queue.shift();
    const k = key(cfg);
    if (seen.has(k)) continue;
    seen.add(k);

    // live stack view (last explored)
    showStack(cfg.stack);

    // If consumed all input, still allow ε-moves before accept check
    if (acceptCheck(cfg)){
      accepted = true;
      break;
    }

    const curSym = cfg.i < input.length ? input[cfg.i] : null;
    const top = cfg.stack.length ? cfg.stack[cfg.stack.length-1] : '';

    // Try transitions: matching input symbol and ε, when top matches
    const candidates = trans.filter(t => t.from === cfg.state && (t.input === EPS || (curSym !== null && t.input === curSym)));

    for (const t of candidates){
      // top must match
      const needTop = t.top === EPS ? null : t.top;
      if (needTop !== null && needTop !== top) continue;

      // clone config
      const ncfg = {
        state: t.to,
        i: cfg.i + (t.input === EPS ? 0 : 1),
        stack: cfg.stack.slice()
      };

      // pop if top required
      if (needTop !== null){
        ncfg.stack.pop();
      }

      // push string (rightmost becomes top). ε means push nothing.
      if (t.push !== EPS){
        // allow sequences like "AZ"
        const arr = t.push.split('');
        for (let j = arr.length-1; j >= 0; j--){
          ncfg.stack.push(arr[j]);
        }
      }

      addLog(`q${cfg.state}, i=${cfg.i}, top=${top||'∅'} --(${t.input}, ${t.top}→${t.push})--> q${ncfg.state}, i=${ncfg.i}, stack=[${ncfg.stack.join('')||'∅'}]`);
      queue.push(ncfg);
    }
  }

  if (accepted){
    resultEl.textContent = '✅ Accepted';
    resultEl.className = 'result-ok';
  } else {
    resultEl.textContent = '❌ Rejected';
    resultEl.className = 'result-bad';
  }
}

// ======= Nice defaults to try quickly =======
// Create a tiny PDA skeleton: q0 (start), q1 (accept)
(function seed(){
  const q0 = drawState(180, 220);
  const q1 = drawState(420, 220); toggleAccept(q1.id);
  setStart(q0.id);
  // Example PDA for { a^n b^n | n>=1 } with Z as bottom:
  // q0: read a, push A
  addTransition({from:q0.id, to:q0.id, input:'a', top:EPS, push:'A'}); // push A ignoring top (we'll pop later)
  // q0 -> q1 on first b, switch mode by requiring top A
  addTransition({from:q0.id, to:q1.id, input:'b', top:'A', push:EPS});
  // q1: keep matching b while popping A
  addTransition({from:q1.id, to:q1.id, input:'b', top:'A', push:EPS});
  // Accept by empty stack (select in UI) or toggle final & both
})();
