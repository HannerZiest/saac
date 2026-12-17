/* =========================================================================
   game.js -- states, the main loop, and all combat / crime resolution.

   States: title -> playing (<-> paused) -> gameover | victory
   Progress is by trapdoor now: kill the boss, the reward drops in the
   middle of the room, and a hatch opens next to it when you are ready.
   ========================================================================= */

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.state = 'title';
    this.time = 0;

    this.floorNum = 1;
    this.theme = THEMES[0];
    this.floor = null;
    this.room = null;
    this.player = null;
    this.wanted = new Wanted();

    this.transitionT = 0;
    this.shakeT = 0; this.shakeMag = 0;
    this.toast = null;
    this.bannerMsg = null;
    this.roomClearT = 0;
    this.stats = { kills: 0, rooms: 0, coins: 0, crimes: 0, floors: 0 };
    this.pendingPortal = null;
    this.charIndex = 0;

    this.lastTime = 0;
    this.loop = this.loop.bind(this);
    Renderer.init();
  }

  /* ---- run lifecycle --------------------------------------------------- */
  startRun(character) {
    this.player = new Player(character || characterAt(this.charIndex));
    this.floorNum = 1;
    this.stats = { kills: 0, rooms: 0, coins: 0, crimes: 0, floors: 0 };
    this.wanted.reset();
    this.buildFloor();
    this.state = 'playing';
  }

  nextFloor() {
    this.floorNum++;
    this.stats.floors++;
    this.player.heal(2);
    this.player.invuln = 1.2;
    this.buildFloor();
    this.state = 'playing';
  }

  buildFloor() {
    this.theme = themeForFloor(this.floorNum);
    this.floor = generateFloor(this.floorNum, this.player);
    this.room = this.floor.start;
    this.room.visited = true;
    this.room.spawnContents(this);
    this.player.x = ROOM_W / 2;
    this.player.y = ROOM_H * 0.62;
    this.player.vx = this.player.vy = 0;
    this.player.dead = false;
    this.player.onRoomEnter();
    Particles.clear();
    Motes.reset();
    this.toast = null;
    this.transitionT = 0.4;
    this.roomClearT = 0;
    this.banner(this.theme.name, 'floor ' + this.floorNum, this.theme.lightColor);
  }

  showToast(name, desc, flavor) {
    this.toast = { name: name, desc: desc, flavor: flavor || null, t: 0, life: 3.4 };
  }

  banner(title, sub, color) {
    this.bannerMsg = { title: title, sub: sub, color: color, t: 0, life: 2.4 };
  }

  shake(mag) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeT = Math.max(this.shakeT, 0.3);
  }

  roomLabel() {
    const t = this.room.type;
    if (t === ROOM_SHOP) return 'SHOP';
    if (t === ROOM_TREASURE) return 'TREASURE ROOM';
    if (t === ROOM_SECRET) return 'SECRET ROOM';
    if (t === ROOM_DEVIL) return 'DEVIL ROOM';
    if (t === ROOM_ANGEL) return 'ANGEL ROOM';
    if (t === ROOM_BOSS) return 'BOSS';
    if (t === ROOM_START) return 'START';
    return null;
  }

  /* ---- items ------------------------------------------------------------ */
  giveItem(item, source) {
    this.player.addItem(item, this);
    Music.sting('item');
    this.showToast(item.name, item.desc, item.flavor);
    Particles.burst(source ? source.x : this.player.x, source ? source.y : this.player.y,
      22, item.color, 210, 5, { glow: true });
    Particles.ring(source ? source.x : this.player.x, source ? source.y - 10 : this.player.y,
      8, 90, item.color, 0.5);
  }

  /* ---- explosions -------------------------------------------------------- */
  explode(x, y, radius, damage, friendly, opts) {
    const o = opts || {};
    const color = o.color || '#ff9a3c';
    this.shake(o.small ? 6 : 13);
    Particles.ring(x, y, 10, radius * 1.15, color, 0.4);
    Particles.burst(x, y, o.small ? 12 : 26, color, 300, 7, { glow: true });
    Particles.smoke(x, y, o.small ? 4 : 10, '#5a5260');
    Particles.sparks(x, y, o.small ? 6 : 16, '#ffd27a', 300);
    this.room.addDecal(x, y, 'rgba(20,14,12,1)', radius * 0.5);

    for (let i = 0; i < this.room.enemies.length; i++) {
      const e = this.room.enemies[i];
      if (e.spawnT > 0) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < radius + e.r) {
        const n = normalizeTo(x, y, e.x, e.y);
        const falloff = 1 - clamp(d / (radius + e.r), 0, 1) * 0.5;
        if (e.isInnocent) { e.hurt(damage * falloff, n.x, n.y, this); }
        else this.hitEnemy(e, damage * falloff, n.x, n.y, null);
      }
    }

    /* your own bombs are not polite */
    const p = this.player;
    const pd = dist(x, y, p.x, p.y);
    if (pd < radius * 0.86 + p.r) {
      p.takeDamage(o.enemyBlast ? 2 : 1, x, y, this);
    }

    /* clear incoming fire and break the scenery */
    for (let i = this.room.projectiles.length - 1; i >= 0; i--) {
      const pr = this.room.projectiles[i];
      if (!pr.friendly && dist(x, y, pr.x, pr.y) < radius) this.room.projectiles.splice(i, 1);
    }
    if (o.bomb) {
      this.room.breakRockAt(x, y, radius * 0.75);
      if (this.room.revealSecretFrom(x, y, radius, this.floor)) {
        this.banner('A WAY THROUGH', 'something was behind that wall', '#b47aff');
        Music.sting('secret');
      }
    }
    Renderer.addLight(x, y, radius * 3, color, 1);
  }

  /* ---- damage ------------------------------------------------------------ */
  hitEnemy(e, damage, dirX, dirY, fx) {
    const p = this.player;
    e.hurt(damage, dirX, dirY, this);
    this.room.addDecal(e.x + rand(-8, 8), e.y + rand(-4, 10), 'rgba(90,16,24,1)', rand(7, 14));

    if (fx) {
      if (fx.poison) e.poison(3, 1.4 + p.damage * 0.12);
      if (fx.freeze) e.freeze(1.6);
      if (fx.chain) this.chainTo(e, damage * 0.5);
    }
    if (p.lifesteal > 0 && e.dead && chance(p.lifesteal)) {
      p.heal(1);
      Particles.burst(e.x, e.y, 8, '#ff6a7a', 150, 4, { glow: true });
    }
  }

  chainTo(from, damage) {
    let best = null, bd = 150 * 150;
    for (let i = 0; i < this.room.enemies.length; i++) {
      const e = this.room.enemies[i];
      if (e === from || e.spawnT > 0 || e.isInnocent) continue;
      const d = dist2(from.x, from.y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return;
    best.hurt(damage, 0, 0, this);
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      Particles.add({
        x: lerp(from.x, best.x, t) + rand(-5, 5),
        y: lerp(from.y, best.y, t) + rand(-5, 5),
        vx: 0, vy: 0, r: 2.4, life: 0.18, color: '#bfe8ff', glow: true, gravity: 0
      });
    }
  }

  /* ---- crime and punishment ---------------------------------------------
     One incident, one star. Grazing a bystander and finishing it off is the
     same incident; so is a whole firefight with one squad. Stars only pile
     up if you keep starting new trouble. */
  witnessCrime(entity, kind) {
    this.stats.crimes++;
    switch (kind) {
      case 'assault':
        if (this.wanted.crime(1, this)) {
          this.banner('WANTED', 'somebody saw that', '#ffd24a');
          Music.sting('wanted');
        }
        this.spawnPoliceSquad(randInt(3, 4), 'called');
        break;
      case 'murder':
        /* the star was already taken when you shot it -- this just makes it
           worse for everyone involved */
        this.showToast('THAT WAS A BYSTANDER', 'the stars in the corner are yours now');
        break;
      case 'copkill':
        this.wanted.copKill(this);
        break;
      case 'theft':
        this.wanted.crime(2, this);
        break;
    }
  }

  spawnPoliceSquad(count, reason) {
    const room = this.room;
    /* come in through a door if there is one, otherwise kick through a wall */
    const dirs = [];
    for (let d = 0; d < 4; d++) if (room.doors[d] && !room.doorSecret[d]) dirs.push(d);
    const dir = dirs.length ? choice(dirs) : randInt(0, 3);
    const door = room.doorPoint(dir);
    const inward = DIRS[OPPOSITE[dir]];

    for (let i = 0; i < count; i++) {
      const swat = this.wanted.stars >= 4 && i % 2 === 1;
      const C = swat ? Swat : Police;
      const e = new C(
        door.x + inward.dx * (36 + i * 26) + rand(-14, 14),
        door.y + inward.dy * (36 + i * 26) + rand(-14, 14),
        this.floorNum);
      e.applyTheme(null);
      e.spawnT = 0.35 + i * 0.12;
      e.x = clamp(e.x, TILE + 20, ROOM_W - TILE - 20);
      e.y = clamp(e.y, TILE + 20, ROOM_H - TILE - 20);
      room.enemies.push(e);
    }
    this.shake(9);
    Particles.burst(door.x, door.y, 20, '#5aa8ff', 240, 5, { glow: true });
    this.banner('POLICE', reason === 'called' ? 'somebody called it in' : 'routine patrol', '#5aa8ff');
  }

  onSteal(pickup) {
    const item = pickup.item;
    pickup.dead = true;
    this.giveItem(item, pickup);
    this.showToast('STOLEN: ' + item.name, 'the shop is closed. permanently.');

    /* every other shop item on this floor is gone */
    for (let i = 0; i < this.floor.list.length; i++) {
      const r = this.floor.list[i];
      if (r.type !== ROOM_SHOP) continue;
      for (let k = r.pickups.length - 1; k >= 0; k--) {
        const pk = r.pickups[k];
        if (pk.kind === 'item' && pk !== pickup) {
          Particles.burst(pk.x, pk.y - 10, 14, '#f0c53c', 190, 4);
          r.pickups.splice(k, 1);
        }
      }
      r.itemDefs.length = 0;
      /* and the shopkeeper stops being a shopkeeper */
      for (let k = r.npcs.length - 1; k >= 0; k--) {
        if (r.npcs[k].who === 'shopkeeper') {
          const npc = r.npcs[k];
          const angry = new AngryShopkeeper(npc.x, npc.y, this.floorNum);
          angry.spawnT = 0.4;
          r.enemies.push(angry);
          r.npcs.splice(k, 1);
        }
      }
      for (let k = 0; k < r.npcDefs.length; k++) {
        if (r.npcDefs[k].who === 'shopkeeper') r.npcDefs.splice(k--, 1);
      }
    }
    this.witnessCrime(pickup, 'theft');
    this.shake(12);
  }

  /* ---- room transitions --------------------------------------------------- */
  changeRoom(dir) {
    const next = this.floor.at(this.room.gx + DIRS[dir].dx, this.room.gy + DIRS[dir].dy);
    if (!next) return;

    this.room.projectiles.length = 0;
    this.room.beams.length = 0;
    this.room.shells.length = 0;
    Particles.clear();

    this.room = next;
    const firstVisit = !next.visited;
    next.visited = true;
    next.discovered = true;
    next.spawnContents(this);

    const entry = next.entryPoint(OPPOSITE[dir], this.player.r);
    this.player.x = entry.x; this.player.y = entry.y;
    this.player.vx = this.player.vy = 0;
    this.player.invuln = Math.max(this.player.invuln, 0.7);
    this.player.onRoomEnter();

    this.transitionT = 0.26;
    this.wanted.rollForRoom(this);
    if (firstVisit) {
      if (next.type === ROOM_BOSS) {
        const b = next.enemies.find(function (e) { return e.isBoss; });
        if (b) { this.banner(b.title, b.subtitle, '#e8404a'); Music.sting('boss'); }
      } else if (next.type === ROOM_SECRET) {
        this.banner('SECRET ROOM', 'nobody has been in here', '#b47aff');
      } else if (next.type === ROOM_SHOP) {
        this.banner('THE SHOP', 'he takes coins, and notices everything else', '#9cd84a');
      }
    }
  }

  /* A standalone reward room reached through a portal. */
  enterSpecialRoom(kind) {
    const room = new Room(0, 0, kind === 'devil' ? ROOM_DEVIL : ROOM_ANGEL);
    /* park it on a free grid cell so the minimap can show it */
    outer:
    for (let gx = 0; gx < FLOOR_GRID; gx++) {
      for (let gy = 0; gy < FLOOR_GRID; gy++) {
        if (!this.floor.at(gx, gy)) { room.gx = gx; room.gy = gy; break outer; }
      }
    }
    room.cleared = true;
    room.visited = true;
    room.spawned = true;
    room.torches = buildTorches(room);

    const pool = kind === 'devil' ? 'devil' : 'angel';
    const n = kind === 'devil' ? 2 : 1;
    const taken = this.player.items.slice();
    for (let i = 0; i < n; i++) {
      const item = pickItem(taken, pool);
      taken.push(item);
      room.pickups.push(new Pickup(ROOM_W * (n === 1 ? 0.5 : 0.36 + i * 0.28), ROOM_H * 0.42,
        'item', item, { heartCost: kind === 'devil' ? 2 : 0 }));
    }
    if (kind === 'angel') {
      room.pickups.push(new Pickup(ROOM_W * 0.3, ROOM_H * 0.6, 'full'));
      room.pickups.push(new Pickup(ROOM_W * 0.7, ROOM_H * 0.6, 'full'));
    } else {
      room.pickups.push(new Pickup(ROOM_W * 0.5, ROOM_H * 0.68, 'bomb'));
    }
    room.trapdoor = new Trapdoor(ROOM_W / 2, ROOM_H * 0.82);

    this.floor.add(room);
    this.room = room;
    this.player.x = ROOM_W / 2; this.player.y = ROOM_H * 0.28;
    this.player.vx = this.player.vy = 0;
    this.player.invuln = 1;
    this.transitionT = 0.35;
    Particles.clear();
    this.banner(kind === 'devil' ? 'DEVIL ROOM' : 'ANGEL ROOM',
      kind === 'devil' ? 'it costs what you have left' : 'nothing here asks for anything',
      kind === 'devil' ? '#e03040' : '#ffe9a0');
  }

  onBossDefeated() {
    const room = this.room;
    this.floor.bossDefeated = true;
    this.shake(20);

    /* the reward lands in the middle of the room, not on a menu */
    const item = pickItem(this.player.items, 'boss');
    room.pickups.push(new Pickup(ROOM_W / 2, ROOM_H * 0.46, 'item', item));
    room.pickups.push(new Pickup(ROOM_W * 0.38, ROOM_H * 0.62, 'full'));
    room.pickups.push(new Pickup(ROOM_W * 0.62, ROOM_H * 0.62, 'coin'));
    room.trapdoor = new Trapdoor(ROOM_W / 2, ROOM_H * 0.78);

    /* and sometimes something opens up beside it */
    const roll = Math.random();
    if (roll < 0.3) room.portals.push(new Portal(ROOM_W * 0.26, ROOM_H * 0.78, 'devil'));
    else if (roll < 0.52) room.portals.push(new Portal(ROOM_W * 0.74, ROOM_H * 0.78, 'angel'));

    this.banner('THE FLOOR IS YOURS', 'take what dropped, then find the hatch', '#f0c53c');
  }

  descend() {
    if (this.floorNum >= THEMES.length) {
      this.state = 'victory';
      return;
    }
    this.nextFloor();
  }

  /* ---- meta input -------------------------------------------------------- */
  handleMetaInput() {
    if (Input.pressed('KeyM')) {
      const muted = Music.toggleMute();
      this.showToast(muted ? 'MUSIC OFF' : 'MUSIC ON', 'press M again');
    }
    if (Input.pressed('KeyF')) {
      const q = Renderer.toggleQuality();
      this.showToast('LIGHTING: ' + q.toUpperCase(), q === 'high' ? 'full dynamic lighting' : 'flat, for slower machines');
    }
    switch (this.state) {
      case 'title':
        if (Input.pressedAny(['ArrowLeft', 'KeyA'])) {
          this.charIndex = (this.charIndex + CHARACTERS.length - 1) % CHARACTERS.length;
        } else if (Input.pressedAny(['ArrowRight', 'KeyD'])) {
          this.charIndex = (this.charIndex + 1) % CHARACTERS.length;
        } else if (Input.pressedAny(['Enter', 'Space'])) {
          this.startRun();
        }
        return;
      case 'gameover':
        if (Input.pressedAny(['KeyR', 'Enter'])) this.startRun();
        else if (Input.pressed('Escape')) this.state = 'title';
        return;
      case 'victory':
        if (Input.pressed('Enter')) { this.nextFloor(); }
        else if (Input.pressed('KeyR')) this.startRun();
        else if (Input.pressed('Escape')) this.state = 'title';
        return;
      case 'paused':
        if (Input.pressedAny(['KeyP', 'Escape'])) this.state = 'playing';
        else if (Input.pressed('KeyR')) this.startRun();
        return;
      default:
        if (Input.pressedAny(['KeyP', 'Escape'])) this.state = 'paused';
        else if (Input.pressed('KeyR')) this.startRun();
    }
  }

  /* ---- update ------------------------------------------------------------ */
  update(dt) {
    this.time += dt;
    this.handleMetaInput();

    /* the orchestra follows you from room to room */
    Music.setTrack(Music.trackForRoom(this));
    Music.update(this);

    if (this.shakeT > 0) { this.shakeT -= dt; if (this.shakeT <= 0) this.shakeMag = 0; }
    if (this.toast) {
      this.toast.t += dt; this.toast.life -= dt;
      if (this.toast.life <= 0) this.toast = null;
    }
    if (this.bannerMsg) {
      this.bannerMsg.t += dt * 3; this.bannerMsg.life -= dt * 0.45;
      if (this.bannerMsg.life <= 0) this.bannerMsg = null;
    }

    if (this.state !== 'playing') { Particles.update(dt); return; }

    Motes.update(dt, this.theme);
    if (this.roomClearT > 0) this.roomClearT -= dt;

    if (this.transitionT > 0) {
      this.transitionT -= dt;
      Particles.update(dt);
      return;
    }

    this.updatePlaying(dt);
  }

  updatePlaying(dt) {
    const room = this.room;
    const p = this.player;
    GLOBAL_ENEMY_SLOW = 1 - clamp(p.slowAura, 0, 0.55);

    this.wanted.update(dt, this);
    p.update(dt, room, this);
    room.update(dt, this);

    for (let i = 0; i < room.enemies.length; i++) room.enemies[i].update(dt, room, this);
    this.separateEnemies(room.enemies);

    /* --- projectiles --- */
    for (let i = room.projectiles.length - 1; i >= 0; i--) {
      const pr = room.projectiles[i];
      /* an explosion partway through this loop clears incoming fire out of
         the same array, so the index can fall off the end under us */
      if (!pr) continue;
      pr.update(dt, room, this);

      if (!pr.dead && pr.friendly) {
        /* damaging aura carried by each tear (Aureole) */
        if (pr.aura > 0) {
          for (let j = 0; j < room.enemies.length; j++) {
            const e = room.enemies[j];
            if (e.spawnT > 0 || e.isInnocent) continue;
            if (dist2(pr.x, pr.y, e.x, e.y) < Math.pow(34 + e.r, 2)) {
              this.hitEnemy(e, pr.aura * 10 * dt, 0, 0, null);
            }
          }
        }
        for (let j = 0; j < room.enemies.length; j++) {
          const e = room.enemies[j];
          if (e.spawnT > 0) continue;
          if (pr.hits && pr.hits.indexOf(e) !== -1) continue;
          if (!circlesOverlap(pr, e)) continue;

          if (e.blocks && e.blocks(pr.x, pr.y)) {
            Particles.sparks(pr.x, pr.y, 6, '#d8dee8', 170);
            pr.dead = true;
            break;
          }
          const n = normalizeTo(0, 0, pr.vx, pr.vy);
          const knock = pr.fx ? pr.fx.knock : 1;
          if (e.isInnocent) e.hurt(pr.damage, n.x * knock, n.y * knock, this);
          else this.hitEnemy(e, pr.damage, n.x * knock, n.y * knock, pr.fx);
          Particles.splash(pr.x, pr.y, '#bfefff');

          if (pr.fx && pr.fx.pierce) {
            if (!pr.hits) pr.hits = [];
            pr.hits.push(e);
          } else {
            pr.die(this, e);
          }
          break;
        }
      } else if (!pr.dead && !pr.friendly) {
        if (p.invuln <= 0 && circlesOverlap(pr, p)) {
          if (p.takeDamage(pr.damage, pr.x, pr.y, this)) this.shake(8);
          Particles.splash(pr.x, pr.y, pr.color);
          pr.dead = true;
        }
      }

      if (pr.dead) {
        if (pr.friendly) Particles.splash(pr.x, pr.y, '#9fe4ff');
        room.projectiles.splice(i, 1);
      }
    }

    /* --- shells, beams, bombs --- */
    for (let i = room.shells.length - 1; i >= 0; i--) {
      const sh = room.shells[i];
      if (!sh) continue;
      sh.update(dt, room, this);
      if (sh.dead) room.shells.splice(i, 1);
    }
    for (let i = room.beams.length - 1; i >= 0; i--) {
      const b = room.beams[i];
      if (!b) continue;
      b.update(dt);
      if (b.firing) {
        if (b.friendly) {
          for (let j = 0; j < room.enemies.length; j++) {
            const e = room.enemies[j];
            if (e.spawnT > 0) continue;
            if (b.hits(e)) {
              const key = j;
              b.hitCooldown[key] = (b.hitCooldown[key] || 0) - dt;
              if (b.hitCooldown[key] <= 0) {
                b.hitCooldown[key] = 0.1;
                if (e.isInnocent) e.hurt(b.damage * 0.4, 0, 0, this);
                else this.hitEnemy(e, b.damage * 0.4, 0, 0, null);
              }
            }
          }
        } else if (b.hits(p)) {
          if (p.takeDamage(1, b.x, b.y, this)) this.shake(9);
        }
      }
      if (b.dead) room.beams.splice(i, 1);
    }
    for (let i = room.bombs.length - 1; i >= 0; i--) {
      const bm = room.bombs[i];
      if (!bm) continue;
      bm.update(dt, room, this);
      if (bm.dead) room.bombs.splice(i, 1);
    }

    /* --- contact damage --- */
    for (let i = 0; i < room.enemies.length; i++) {
      const e = room.enemies[i];
      if (e.spawnT > 0 || e.contactDamage <= 0 || e.z > 12) continue;
      if (circlesOverlap(e, p)) {
        if (p.takeDamage(e.contactDamage, e.x, e.y, this)) this.shake(8);
      }
    }

    /* --- deaths --- */
    for (let i = room.enemies.length - 1; i >= 0; i--) {
      const e = room.enemies[i];
      if (!e.dead) continue;
      room.enemies.splice(i, 1);
      this.stats.kills++;
      room.addDecal(e.x, e.y + 6, 'rgba(80,14,22,1)', e.r * 0.9);
      Particles.gibs(e.x, e.y, e.isBoss ? 26 : 9, e.color);
      Particles.burst(e.x, e.y, e.isBoss ? 40 : 12, e.color, e.isBoss ? 300 : 190, e.isBoss ? 8 : 5);

      if (e.isBoss) {
        const more = room.enemies.some(function (o) { return o.isBoss; });
        if (!more) { this.onBossDefeated(); }
        continue;
      }
      if (e.isInnocent || e.isPolice || e.isShopkeeper) continue;

      /* drops */
      const luck = this.player.luck;
      if (chance(0.17 + this.player.coinLuck * 0.14 + luck * 0.03)) {
        room.pickups.push(new Pickup(e.x, e.y, 'coin', null,
          { vx: rand(-60, 60), vy: rand(-60, 60) }));
      }
      if (chance(0.06 + luck * 0.03)) room.pickups.push(new Pickup(e.x, e.y, 'half'));
      else if (chance(0.03 + luck * 0.02)) room.pickups.push(new Pickup(e.x, e.y, 'full'));
      if (chance(0.05)) room.pickups.push(new Pickup(e.x, e.y, 'bomb'));
    }

    /* --- pickups --- */
    for (let i = room.pickups.length - 1; i >= 0; i--) {
      const pk = room.pickups[i];
      if (pk.spawnT > 0.25 && circlesOverlap(pk, p)) {
        const before = p.coins;
        if (pk.collect(p, this) && p.coins > before) this.stats.coins += p.coins - before;
      }
      if (pk.dead) room.pickups.splice(i, 1);
    }

    /* --- clearing --- */
    if (!room.cleared) {
      const left = room.enemies.filter(function (e) { return e.countsForClear; }).length;
      if (left === 0) {
        room.cleared = true;
        room.invalidate();
        this.stats.rooms++;
        this.roomClearT = 0.8;
        for (let i = room.projectiles.length - 1; i >= 0; i--) {
          if (!room.projectiles[i].friendly) room.projectiles.splice(i, 1);
        }
      }
    }

    /* --- death --- */
    if (p.dead) {
      Particles.gibs(p.x, p.y, 18, '#e8404a');
      Particles.burst(p.x, p.y, 24, '#e8404a', 210, 6);
      this.shake(16);
      Music.sting('death');
      this.state = 'gameover';
      return;
    }

    /* --- trapdoor and portals --- */
    if (room.trapdoor && dist(p.x, p.y, room.trapdoor.x, room.trapdoor.y) < 24) {
      Music.sting('descend');
      this.descend();
      return;
    }
    for (let i = 0; i < room.portals.length; i++) {
      const po = room.portals[i];
      if (dist(p.x, p.y, po.x, po.y) < 26) {
        this.enterSpecialRoom(po.kind);
        return;
      }
    }

    /* --- doors --- */
    if (room.cleared) {
      const th = TILE * 0.5;
      let dir = -1;
      if (p.y < th) dir = 0;
      else if (p.x > ROOM_W - th) dir = 1;
      else if (p.y > ROOM_H - th) dir = 2;
      else if (p.x < th) dir = 3;
      if (dir >= 0 && room.doors[dir] && !room.doorSecret[dir]) this.changeRoom(dir);
    }

    Particles.update(dt);
  }

  separateEnemies(list) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.isBoss || b.isBoss || a.spectral || b.spectral) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const rr = a.r + b.r;
        const d2v = dx * dx + dy * dy;
        if (d2v > 0.0001 && d2v < rr * rr) {
          const d = Math.sqrt(d2v);
          const push = (rr - d) * 0.5;
          const nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
        }
      }
    }
  }

  /* ---- draw --------------------------------------------------------------- */
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#08070a';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (this.state === 'title') { UI.drawTitle(ctx, this); return; }

    Renderer.beginFrame();

    ctx.save();
    if (this.shakeT > 0) {
      const m = this.shakeMag * (this.shakeT / 0.3);
      ctx.translate(rand(-m, m), rand(-m, m));
    }

    ctx.save();
    ctx.translate(0, HUD_H);
    ctx.beginPath();
    ctx.rect(0, 0, ROOM_W, ROOM_H);
    ctx.clip();

    this.room.drawFloorAndWalls(ctx, this.theme, this.time);
    this.room.drawEntities(ctx, this);
    Motes.draw(ctx, this.theme);
    Particles.draw(ctx);

    Renderer.composite(ctx, this.theme, this.time);

    if (this.roomClearT > 0) {
      ctx.fillStyle = 'rgba(255,240,200,' + (this.roomClearT / 0.8 * 0.14).toFixed(3) + ')';
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }
    if (this.player.hurtFlash > 0) {
      const a = this.player.hurtFlash / 0.35;
      const g = ctx.createRadialGradient(ROOM_W / 2, ROOM_H / 2, ROOM_H * 0.2,
        ROOM_W / 2, ROOM_H / 2, ROOM_W * 0.6);
      g.addColorStop(0, 'rgba(200,20,30,0)');
      g.addColorStop(1, 'rgba(200,20,30,' + (0.5 * a).toFixed(3) + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }
    if (this.wanted.stars > 0) {
      /* a faint blue pulse while the heat is on */
      const a = 0.05 + this.wanted.stars * 0.012 + Math.sin(this.time * 3) * 0.02;
      ctx.fillStyle = 'rgba(60,120,255,' + Math.max(0, a).toFixed(3) + ')';
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }
    if (this.transitionT > 0) {
      ctx.fillStyle = 'rgba(6,5,8,' + clamp(this.transitionT / 0.26, 0, 1).toFixed(3) + ')';
      ctx.fillRect(0, 0, ROOM_W, ROOM_H);
    }
    ctx.restore();

    UI.drawHUD(ctx, this);
    UI.drawMinimap(ctx, this);

    const bosses = this.room.enemies.filter(function (e) { return e.isBoss && e.spawnT <= 0; });
    if (bosses.length) UI.drawBossBar(ctx, bosses);

    if (this.bannerMsg) UI.drawBanner(ctx, this.bannerMsg);
    if (this.toast) UI.drawToast(ctx, this.toast);

    if (this.state === 'paused') UI.drawPause(ctx, this);
    else if (this.state === 'gameover') UI.drawGameOver(ctx, this);
    else if (this.state === 'victory') UI.drawVictory(ctx, this);

    ctx.restore();
  }

  /* ---- main loop ----------------------------------------------------------- */
  loop(ts) {
    if (!this.lastTime) this.lastTime = ts;
    const dt = Math.min(0.05, (ts - this.lastTime) / 1000) || 0;
    this.lastTime = ts;
    this.update(dt);
    this.draw();
    Input.endFrame();
    requestAnimationFrame(this.loop);
  }

  start() { requestAnimationFrame(this.loop); }
}

/* ---- bootstrap ------------------------------------------------------------ */
(function () {
  const canvas = document.getElementById('game');
  Input.init();
  const game = new Game(canvas);
  window.GAME = game;
  game.start();
})();
