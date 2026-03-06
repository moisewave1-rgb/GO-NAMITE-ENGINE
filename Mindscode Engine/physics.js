/**
 * PHYSICS.JS - Intégration de Matter.js pour Wave Engine
 * Rôle : 
 * 1. Créer des objets de configuration physique (RigidBody) dans l'éditeur.
 * 2. Injecter le moteur Matter.js et la boucle de synchronisation dans le Runtime généré.
 */

const WavePhysics = {
    name: "Physics",
    
    // Initialisation du plugin
    init: (Core) => {
        console.log("WavePhysics Plugin Loaded");
        
        // --- MONKEY PATCHING DU RUNTIME ---
        // On intercepte la génération du HTML du jeu pour y injecter Matter.js et notre logique
        const originalBuild = Core.Runtime.buildGameHTML;
        
        Core.Runtime.buildGameHTML = () => {
            // 1. Générer le HTML standard (optimisé WebGL)
            let html = originalBuild();
            
            // 2. Préparer le script d'injection Physics
            const physicsScript = `
            <script src="https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js"></script>
            <script>
                // --- WAVE PHYSICS RUNTIME ---
                (function() {
                    const Engine = Matter.Engine,
                          Render = Matter.Render,
                          Runner = Matter.Runner,
                          Bodies = Matter.Bodies,
                          Composite = Matter.Composite,
                          Events = Matter.Events;

                    // Init Moteur
                    const engine = Engine.create();
                    const world = engine.world;
                    const runner = Runner.create();
                    
                    // Désactiver la gravité par défaut si besoin (ici on la laisse par défaut à 1)
                    // engine.world.gravity.y = 1;

                    // Map pour lier Body ID -> WaveObject ID
                    const syncList = [];

                    // Préparation : Lister les configurations Physics (RigidBody Objects)
                    const rbConfigs = {};
                    Object.values(elements).forEach(e => {
                        if(e.type === 'rigidbody' && e.vals && e.vals.parentId) {
                            rbConfigs[e.vals.parentId] = e.vals;
                        }
                    });

                    // 1. PARSING DE TOUS LES ÉLÉMENTS SCÈNE
                    // On parcourt tous les WaveObjects normaux.
                    // Si un objet a une collision définie, on crée un corps physique.
                    const elList = Object.values(elements);
                    
                    elList.forEach(parent => {
                        // Ignorer les icônes rigidbody ou objets sans collision
                        if(parent.type === 'rigidbody' || parent.id === 'main-obj') return;
                        const col = parent.collision;
                        if(!col || col.type === 'none') return;

                        // Configuration Physique : Soit depuis RigidBody lié, soit Par Défaut (Static)
                        const rbVals = rbConfigs[parent.id];
                        
                        // Si pas de RigidBody attaché, c'est un Mur/Décor (Static) par défaut.
                        // Sinon, on prend les valeurs définies par l'utilisateur.
                        const isStatic = rbVals ? rbVals.isStatic : true;
                        const density = rbVals ? (rbVals.density || 0.001) : 0.001;
                        const friction = rbVals ? (rbVals.friction || 0.1) : 0.1;
                        const restitution = rbVals ? (rbVals.restitution || 0.0) : 0.0;
                        const frictionAir = rbVals ? (rbVals.frictionAir || 0.01) : 0.01;

                        // Création du Body Matter.js
                        // Attention : Matter positionne au CENTRE, Wave au TOP-LEFT.
                        // On doit calculer le centre en tenant compte du sprite ET de l'offset de collision.
                        
                        // 1. Centre du Sprite
                        const pcx = parent.x + parent.w / 2;
                        const pcy = parent.y + parent.h / 2;

                        // 2. Gestion de la rotation initiale pour l'offset du collider
                        const rad = parent.r * (Math.PI / 180);
                        const cos = Math.cos(rad);
                        const sin = Math.sin(rad);

                        const ox = col.x || 0;
                        const oy = col.y || 0;
                        
                        // Offset tourné dans le monde
                        const worldOx = (ox * cos) - (oy * sin);
                        const worldOy = (ox * sin) + (oy * cos);

                        // 3. Centre final du Body
                        const bcx = pcx + worldOx;
                        const bcy = pcy + worldOy;
                        
                        let body;
                        
                        // Choix de la forme selon le collider édité
                        if (col.type === 'circle' || col.type === 'cylinder') {
                            body = Bodies.circle(bcx, bcy, (col.w || 50) / 2, {
                                isStatic: isStatic, density, friction, frictionAir, restitution, angle: rad
                            });
                        } else {
                            // Box ou Capsule
                            body = Bodies.rectangle(bcx, bcy, col.w || parent.w, col.h || parent.h, {
                                isStatic: isStatic, density, friction, frictionAir, restitution, angle: rad
                            });
                        }

                        Composite.add(world, body);
                        
                        // Si l'objet est DYNAMIQUE, on doit synchroniser Physique -> Visuel.
                        // Si l'objet est STATIQUE, il ne bouge pas, donc pas besoin de sync (opti perf).
                        if(!isStatic) {
                            syncList.push({ body: body, parent: parent, col: col });
                        }
                    });

                    // SUPPRESSION DES MURS INVISIBLES PAR DÉFAUT
                    // Le code original ajoutait des murs ici. Ils sont retirés.
                    // Seuls les objets avec collision placés dans l'éditeur comptent.

                    // 2. BOUCLE DE SYNCHRONISATION (Matter -> Wave Visuals)
                    Events.on(engine, 'afterUpdate', () => {
                        syncList.forEach(item => {
                            if(item.body.isStatic) return;

                            // Conversion Matter (Body Center) -> Wave (Sprite Top-Left)
                            const curRad = item.body.angle;
                            const cCos = Math.cos(curRad);
                            const cSin = Math.sin(curRad);
                            
                            const ox = item.col.x || 0;
                            const oy = item.col.y || 0;
                            
                            // Recalcul de l'offset collider selon la rotation ACTUELLE du body
                            const wOx = (ox * cCos) - (oy * cSin);
                            const wOy = (ox * cSin) + (oy * cCos);
                            
                            // Position du centre du sprite
                            const spriteCx = item.body.position.x - wOx;
                            const spriteCy = item.body.position.y - wOy;

                            // Position Top-Left finale
                            item.parent.x = spriteCx - item.parent.w / 2;
                            item.parent.y = spriteCy - item.parent.h / 2;
                            item.parent.r = item.body.angle * (180 / Math.PI);
                        });
                    });

                    // Démarrage
                    Runner.run(runner, engine);
                    console.log("Wave Physics Engine Started (Fixed)");
                })();
            </script>
            `;
            
            // 3. Injection avant la fermeture du body
            return html.replace('</body>', physicsScript + '</body>');
        };
    },

    // Création d'un RigidBody enfant
    createRigidBody: (parentId) => {
        const parent = Core.state.elements[parentId];
        if(!parent) return null;

        // Création de l'objet de données RigidBody
        const rb = Core.createElement('icon_physics', parent.x, parent.y, 'rigidbody');
        
        // Configuration spécifique
        rb.name = `${parent.name}_RB`;
        rb.w = 40; rb.h = 40; // Juste une icône visuelle dans l'éditeur
        // OPTIMISATION RIGIDBODY: On retire le script par défaut pour éviter l'icone et le panneau de script inutile
        rb.script = ""; 
        
        // Stockage des propriétés physiques dans 'vals'
        rb.vals = {
            parentId: parentId, // Lien vers le parent visuel
            isStatic: false,
            density: 0.001,
            friction: 0.1,
            restitution: 0.5, // Rebond par défaut
            frictionAir: 0.01
        };

        Core.save();
        return rb;
    },

    // Interface de l'inspecteur
    editorUI: (o, container) => {
        if(o.type !== 'rigidbody') return;

        const title = document.createElement('div');
        title.innerHTML = `<div class="grp-title" style="margin-top:0; color:#ff79c6;">PHYSICS (MATTER.JS)</div>`;
        container.appendChild(title);

        const mkRange = (lbl, key, min, max, step, def) => {
            const row = document.createElement('div'); row.className='row';
            const val = o.vals[key] !== undefined ? o.vals[key] : def;
            row.innerHTML = `<label style="width:70px">${lbl}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" style="flex:1"> <span style="font-size:9px;width:30px;text-align:right;">${val}</span>`;
            const inp = row.querySelector('input');
            const sp = row.querySelector('span');
            inp.oninput = e => { 
                const v = parseFloat(e.target.value); 
                o.vals[key] = v; 
                sp.innerText = v;
                Core.save(); 
            };
            return row;
        };

        const mkCheck = (lbl, key, def) => {
             const row = document.createElement('div'); row.className='row';
             const val = o.vals[key] !== undefined ? o.vals[key] : def;
             row.innerHTML = `<label>${lbl}</label><input type="checkbox" ${val?'checked':''}>`;
             const inp = row.querySelector('input');
             inp.onchange = e => { o.vals[key] = e.target.checked; Core.save(); };
             return row;
        };

        container.appendChild(mkCheck("Is Static", "isStatic", false));
        container.appendChild(mkRange("Density", "density", 0.001, 0.1, 0.001, 0.001));
        container.appendChild(mkRange("Friction", "friction", 0, 1, 0.05, 0.1));
        container.appendChild(mkRange("Bounciness", "restitution", 0, 1.2, 0.05, 0.5));
        container.appendChild(mkRange("Air Resist", "frictionAir", 0, 0.5, 0.01, 0.01));
        
        const info = document.createElement('div');
        info.style.cssText = "font-size:9px; color:#6272a4; margin-top:10px; font-style:italic;";
        info.innerText = "L'objet parent '" + (Core.state.elements[o.vals.parentId]?.name || '???') + "' sera contrôlé par ce corps physique.";
        container.appendChild(info);
    }
};

// Auto-register plugin
if(typeof Core !== 'undefined') Core.registerPlugin(WavePhysics);