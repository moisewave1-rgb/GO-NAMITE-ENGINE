/**
 * WAVE_COLLISION.JS
 * Plugin de gestion des collisions pour Wave Engine.
 * Gère l'UI de l'inspecteur et le rendu des Gizmos dans la scène.
 */
const WaveCollision = {
    name: "Collision",
    activeGizmo: null,
    drag: null,

    init: (Core) => {
        // Enregistre le plugin auprès du Core
        console.log("WaveCollision Plugin Loaded");
    },

    // UI : Crée le panneau dans l'inspecteur à droite
    editorUI: (o, container) => {
        // FIX: Ne pas afficher les options de collision pour un Rigidbody technique
        if(o.type === 'rigidbody') return;

        const title = document.createElement('div');
        title.innerHTML = `<div class="grp-title" style="margin-top:0; color:var(--or)">COLLISION</div>`;
        container.appendChild(title);

        // Sélecteur de Type
        const rowType = document.createElement('div');
        rowType.className = 'row';
        rowType.innerHTML = `<label>Type</label><select id="col-type" style="flex:1"><option value="none">Aucune</option><option value="box">Box (Rect)</option><option value="circle">Cercle</option><option value="capsule">Capsule</option><option value="cylinder">Cylindre</option></select>`;
        container.appendChild(rowType);

        const typeSel = rowType.querySelector('select');
        typeSel.value = o.collision ? o.collision.type : 'none';
        
        // Conteneur des propriétés spécifiques
        const propsCont = document.createElement('div');
        container.appendChild(propsCont);

        const updateProps = () => {
            propsCont.innerHTML = '';
            const type = typeSel.value;
            if(type === 'none') {
                o.collision = null;
                WaveCollision.activeGizmo = null;
            } else {
                // Initialiser si vide
                if(!o.collision || o.collision.type !== type) {
                    o.collision = { 
                        type: type, 
                        x: 0, y: 0, 
                        w: type==='circle'||type==='cylinder' ? 50 : o.w, 
                        h: type==='circle'||type==='cylinder' ? 50 : o.h 
                    };
                }
                
                // Champs X / Y (Offset)
                const mkRow = (lbl, key, step=1) => {
                    const r = document.createElement('div'); r.className='row';
                    r.innerHTML=`<label>${lbl}</label><input type="number" step="${step}" value="${o.collision[key]}">`;
                    r.querySelector('input').oninput = e => { o.collision[key] = parseFloat(e.target.value); Core.save(); WaveCollision.refreshGizmo(o); };
                    return r;
                };

                propsCont.appendChild(mkRow('Offset X', 'x'));
                propsCont.appendChild(mkRow('Offset Y', 'y'));

                if(type === 'box') {
                    propsCont.appendChild(mkRow('Largeur', 'w'));
                    propsCont.appendChild(mkRow('Hauteur', 'h'));
                } else if (type === 'circle') {
                    propsCont.appendChild(mkRow('Rayon', 'w')); // w utilisé comme rayon
                } else if (type === 'capsule' || type === 'cylinder') {
                    propsCont.appendChild(mkRow('Largeur/Rayon', 'w'));
                    propsCont.appendChild(mkRow('Hauteur', 'h'));
                }
            }
            Core.save();
            WaveCollision.refreshGizmo(o);
        };

        typeSel.onchange = updateProps;
        if(o.collision) updateProps();
    },

    // RENDU : Affiche le gizmo visuel sur l'objet
    onRender: (o, el) => {
        // Supprimer l'ancien gizmo de collision s'il existe
        const old = el.querySelector('.col-gizmo');
        if(old) old.remove();

        if(!o.collision || o.collision.type === 'none') return;

        const c = o.collision;
        const giz = document.createElement('div');
        giz.className = 'col-gizmo';
        
        // Style de base du gizmo (ne doit pas être coincé par overflow:hidden de l'objet)
        // Astuce: On le place dans l'objet, mais on s'assure que l'objet a overflow:visible (géré par editor.js)
        giz.style.position = 'absolute';
        giz.style.border = '2px solid #ffb86c'; // Orange Dracula
        giz.style.backgroundColor = 'rgba(255, 184, 108, 0.15)';
        giz.style.pointerEvents = 'all'; // Permet le clic
        giz.style.boxSizing = 'border-box';
        giz.style.zIndex = '100';

        // Positionnement relatif au centre de l'objet waveobject
        // L'objet waveobject a son origine (0,0) en haut à gauche.
        // On veut centrer le collider par défaut + offset
        
        // Calcul dimensions
        let w = c.w, h = c.h;
        if(c.type === 'circle') h = w; // Cercle force h=w

        // Centre de l'objet parent
        const cx = o.w / 2;
        const cy = o.h / 2;

        // Position finale (Offset + Centre - Demi-taille du collider)
        const left = cx + c.x - (w / 2);
        const top = cy + c.y - (h / 2);

        giz.style.left = left + 'px';
        giz.style.top = top + 'px';
        giz.style.width = w + 'px';
        giz.style.height = h + 'px';

        // Formes
        if(c.type === 'circle' || c.type === 'cylinder') giz.style.borderRadius = '50%';
        if(c.type === 'capsule') giz.style.borderRadius = '50px';

        // Poignées (Handles)
        const mkH = (cls, cursor) => {
            const h = document.createElement('div');
            h.className = `ch ${cls}`;
            h.style.position='absolute'; h.style.width='8px'; h.style.height='8px'; 
            h.style.background='#ffb86c'; h.style.border='1px solid white'; h.style.cursor=cursor;
            // Gestion Drag via WaveCollision
            h.onmousedown = (e) => WaveCollision.startDrag(e, o, cls);
            return h;
        };

        // Zone de déplacement global (Drag body)
        giz.onmousedown = (e) => {
            if(e.target === giz) WaveCollision.startDrag(e, o, 'move');
        };

        if(c.type === 'box') {
            const nw=mkH('nw','nw-resize'); nw.style.left='-4px'; nw.style.top='-4px'; giz.appendChild(nw);
            const ne=mkH('ne','ne-resize'); ne.style.right='-4px'; ne.style.top='-4px'; giz.appendChild(ne);
            const sw=mkH('sw','sw-resize'); sw.style.left='-4px'; sw.style.bottom='-4px'; giz.appendChild(sw);
            const se=mkH('se','se-resize'); se.style.right='-4px'; se.style.bottom='-4px'; giz.appendChild(se);
        } else if (c.type === 'circle') {
            const r=mkH('r','e-resize'); r.style.right='-4px'; r.style.top='50%'; r.style.marginTop='-4px'; giz.appendChild(r);
        } else if (c.type === 'capsule' || c.type === 'cylinder') {
            const r=mkH('r','e-resize'); r.style.right='-4px'; r.style.top='50%'; r.style.marginTop='-4px'; giz.appendChild(r);
            const b=mkH('b','s-resize'); b.style.bottom='-4px'; b.style.left='50%'; b.style.marginLeft='-4px'; giz.appendChild(b);
        }

        el.appendChild(giz);
    },

    refreshGizmo: (o) => {
        const el = document.getElementById(o.id);
        if(el) WaveCollision.onRender(o, el);
    },

    startDrag: (e, o, type) => {
        e.stopPropagation(); e.preventDefault();
        WaveCollision.drag = {
            active: true,
            type: type,
            o: o,
            sx: e.clientX, sy: e.clientY,
            cx: o.collision.x, cy: o.collision.y,
            cw: o.collision.w, ch: o.collision.h
        };
        const end = () => { WaveCollision.drag = null; window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', end); Core.save(); };
        const move = (ev) => {
            if(!WaveCollision.drag) return;
            const d = WaveCollision.drag;
            const zoom = Core.state.scene.zoom;
            const dx = (ev.clientX - d.sx) / zoom;
            const dy = (ev.clientY - d.sy) / zoom;

            if(d.type === 'move') {
                o.collision.x = d.cx + dx;
                o.collision.y = d.cy + dy;
            } else {
                // Redimensionnement
                if(d.type.includes('e') || d.type === 'r') o.collision.w = Math.max(10, d.cw + dx * 2); // *2 car centré
                if(d.type.includes('s') || d.type === 'b') o.collision.h = Math.max(10, d.ch + dy * 2);
                if(d.type.includes('w')) o.collision.w = Math.max(10, d.cw - dx * 2);
                if(d.type.includes('n')) o.collision.h = Math.max(10, d.ch - dy * 2);
                
                // Contraintes formes
                if(o.collision.type === 'circle') o.collision.h = o.collision.w;
            }
            
            // Mise à jour visuelle immédiate
            WaveCollision.refreshGizmo(o);
            // Mise à jour de l'UI (inputs) si visible
            const inpX = document.querySelector('#inspector-content input[type="number"]:nth-of-type(1)');
            if(inpX) {
                 // Hack rapide pour rafraichir l'UI inspecteur sans tout recréer
                 // Idéalement on appellerait une fonction updateUIValues()
            }
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', end);
    }
};

// Auto-register
if(typeof Core !== 'undefined') Core.registerPlugin(WaveCollision);