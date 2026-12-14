/**
 * Portable first-person controller copied/adapted from koike0324.github.io.
 * Three.js is injected by the host game; this module does not bundle Three.js.
 *
 * Usage:
 * const controller = new FPSController({
 *   THREE, camera, renderer,
 *   worldBounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
 *   colliders: [], // { minX, maxX, minZ, maxZ, minY?, height? }
 *   getGroundHeightAt: (x, z) => 0
 * });
 * // In the game loop:
 * controller.update(deltaSeconds);
 * renderer.render(scene, camera);
 * // On teardown:
 * controller.dispose();
 */
export class FPSController {
  constructor({
    THREE,
    camera,
    renderer,
    worldBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    colliders = [],
    getGroundHeightAt = () => 0,
    joystick = true,
    lookSensitivity = 0.0055,
    moveSpeed = 0.15,
    playerRadius = 0.5,
    eyeHeight = 1.6,
    jumpVelocity = 0.36,
    gravity = 0.019
  }) {
    if (!THREE || !camera || !renderer) {
      throw new Error('FPSController requires THREE, camera, and renderer.');
    }
    this.THREE = THREE;
    this.camera = camera;
    this.renderer = renderer;
    this.worldBounds = worldBounds;
    this.colliders = colliders;
    this.getGroundHeightAt = getGroundHeightAt;
    this.lookSensitivity = lookSensitivity;
    this.moveSpeed = moveSpeed;
    this.playerRadius = playerRadius;
    this.eyeHeight = eyeHeight;
    this.jumpVelocity = jumpVelocity;
    this.gravity = gravity;

    this.position = new THREE.Vector3(0, eyeHeight, 0);
    this.yaw = 0;
    this.pitch = -0.15;
    this.velocityY = 0;
    this.grounded = true;
    this.keys = Object.create(null);
    this.moveForward = 0;
    this.moveRight = 0;
    this.lookPointerId = null;
    this.lookX = 0;
    this.lookY = 0;
    this.joystickPointerId = null;
    this.disposed = false;

    this._onKeyDown = (event) => {
      this.keys[event.key.toLowerCase()] = true;
      if (event.code === 'Space') {
        event.preventDefault();
        this.jump();
      }
    };
    this._onKeyUp = (event) => { this.keys[event.key.toLowerCase()] = false; };
    this._onMouseMove = (event) => {
      if (document.pointerLockElement !== document.body) return;
      this.yaw -= event.movementX * this.lookSensitivity;
      this.pitch = this._clampPitch(this.pitch - event.movementY * this.lookSensitivity);
    };
    this._onPointerDown = (event) => {
      if (event.pointerType === 'mouse' || event.target.closest?.('[data-fps-joystick], [data-fps-jump]')) return;
      if (this.lookPointerId !== null) return;
      if (event.clientX < window.innerWidth * 0.4) return;
      this.lookPointerId = event.pointerId;
      this.lookX = event.clientX;
      this.lookY = event.clientY;
    };
    this._onPointerMove = (event) => {
      if (event.pointerId !== this.lookPointerId) return;
      this.yaw -= (event.clientX - this.lookX) * this.lookSensitivity;
      this.pitch = this._clampPitch(this.pitch - (event.clientY - this.lookY) * this.lookSensitivity);
      this.lookX = event.clientX;
      this.lookY = event.clientY;
    };
    this._onPointerUp = (event) => {
      if (event.pointerId === this.lookPointerId) this.lookPointerId = null;
      if (event.pointerId === this.joystickPointerId) this._releaseJoystick();
    };
    this._onCanvasClick = () => {
      if (document.pointerLockElement !== document.body && document.body.requestPointerLock) {
        document.body.requestPointerLock();
      }
    };
    this._onBlur = () => {
      this.keys = Object.create(null);
      this.moveForward = 0;
      this.moveRight = 0;
      this.lookPointerId = null;
      this._releaseJoystick();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('pointerdown', this._onPointerDown, { passive: true });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('blur', this._onBlur);
    renderer.domElement.addEventListener('click', this._onCanvasClick);

    if (joystick) this._createMobileControls();
    this._applyCamera();
  }

  _clampPitch(value) {
    return Math.max(-1.45, Math.min(1.45, value));
  }

  _createMobileControls() {
    const style = document.createElement('style');
    style.dataset.fpsControllerStyle = 'true';
    style.textContent = `
      [data-fps-controls]{position:fixed;inset:0;z-index:20;pointer-events:none;display:none;touch-action:none}
      [data-fps-joystick]{position:absolute;left:22px;bottom:28px;width:116px;height:116px;border:2px solid #ffffff88;border-radius:50%;background:#11182766;pointer-events:auto;touch-action:none}
      [data-fps-knob]{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px;border-radius:50%;background:#ffffffaa;pointer-events:none}
      [data-fps-jump]{position:absolute;right:28px;bottom:38px;width:70px;height:70px;border:1px solid #ffffffaa;border-radius:50%;background:#1d4ed8bb;color:white;font-weight:700;pointer-events:auto;touch-action:none}
      @media (pointer:coarse){[data-fps-controls]{display:block}}
    `;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.dataset.fpsControls = 'true';
    root.innerHTML = '<div data-fps-joystick><div data-fps-knob></div></div><button type="button" data-fps-jump>JUMP</button>';
    document.body.appendChild(root);
    this.mobileRoot = root;
    this.mobileStyle = style;
    this.joystickElement = root.querySelector('[data-fps-joystick]');
    this.knobElement = root.querySelector('[data-fps-knob]');
    this.jumpElement = root.querySelector('[data-fps-jump]');

    this._onJoystickDown = (event) => {
      event.preventDefault();
      if (this.joystickPointerId !== null) return;
      this.joystickPointerId = event.pointerId;
      try { this.joystickElement.setPointerCapture(event.pointerId); } catch (_) {}
      this._updateJoystick(event.clientX, event.clientY);
    };
    this._onJoystickMove = (event) => {
      if (event.pointerId !== this.joystickPointerId) return;
      event.preventDefault();
      this._updateJoystick(event.clientX, event.clientY);
    };
    this._onJumpDown = (event) => { event.preventDefault(); this.jump(); };
    this.joystickElement.addEventListener('pointerdown', this._onJoystickDown);
    window.addEventListener('pointermove', this._onJoystickMove, { passive: false });
    this.jumpElement.addEventListener('pointerdown', this._onJumpDown);
  }

  _updateJoystick(clientX, clientY) {
    const rect = this.joystickElement.getBoundingClientRect();
    const maxDistance = Math.min(rect.width, rect.height) * 0.38;
    let dx = clientX - (rect.left + rect.width / 2);
    let dy = clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    if (distance > maxDistance) {
      const scale = maxDistance / distance;
      dx *= scale;
      dy *= scale;
    }
    this.knobElement.style.transform = `translate(${dx}px,${dy}px)`;
    this.moveRight = dx / maxDistance;
    this.moveForward = -dy / maxDistance;
  }

  _releaseJoystick() {
    this.joystickPointerId = null;
    this.moveForward = 0;
    this.moveRight = 0;
    if (this.knobElement) this.knobElement.style.transform = 'translate(0,0)';
  }

  jump() {
    if (!this.grounded) return false;
    this.velocityY = this.jumpVelocity;
    this.grounded = false;
    return true;
  }

  setPosition(x, y, z) {
    this.position.set(x, y, z);
    this.velocityY = 0;
    this.grounded = true;
    this._applyCamera();
  }

  setWorld({ worldBounds, colliders, getGroundHeightAt } = {}) {
    if (worldBounds) this.worldBounds = worldBounds;
    if (colliders) this.colliders = colliders;
    if (getGroundHeightAt) this.getGroundHeightAt = getGroundHeightAt;
  }

  _collides(x, z, bottomY, topY) {
    const radius = this.playerRadius;
    for (const c of this.colliders) {
      if (c.type === 'ellipse') continue;
      const obstacleBottom = c.minY ?? 0;
      const obstacleTop = obstacleBottom + (c.height ?? 2);
      if (topY <= obstacleBottom || bottomY >= obstacleTop) continue;
      const nearX = Math.max(c.minX, Math.min(x, c.maxX));
      const nearZ = Math.max(c.minZ, Math.min(z, c.maxZ));
      const dx = x - nearX;
      const dz = z - nearZ;
      if (dx * dx + dz * dz <= radius * radius + 0.0001) return true;
    }
    return false;
  }

  _moveWithCollision(dx, dz, bottomY, topY) {
    let x = this.position.x;
    let z = this.position.z;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / Math.max(0.12, this.playerRadius * 0.35)));
    const stepX = dx / steps;
    const stepZ = dz / steps;
    for (let i = 0; i < steps; i++) {
      const nextX = Math.max(this.worldBounds.minX + this.playerRadius,
        Math.min(x + stepX, this.worldBounds.maxX - this.playerRadius));
      if (!this._collides(nextX, z, bottomY, topY)) x = nextX;
      const nextZ = Math.max(this.worldBounds.minZ + this.playerRadius,
        Math.min(z + stepZ, this.worldBounds.maxZ - this.playerRadius));
      if (!this._collides(x, nextZ, bottomY, topY)) z = nextZ;
    }
    return { x, z };
  }

  update(deltaSeconds) {
    if (this.disposed) return;
    const delta = Math.min(Math.max(deltaSeconds || 0, 0), 0.05);
    const frameScale = delta * 60;
    let forward = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
    let right = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
    if (Math.abs(this.moveForward) + Math.abs(this.moveRight) > 0.001) {
      forward = this.moveForward;
      right = this.moveRight;
    }
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    const dx = -sinYaw * forward + cosYaw * right;
    const dz = -cosYaw * forward - sinYaw * right;
    const length = Math.hypot(dx, dz);
    const sprint = this.keys.shift && forward > 0;
    const speed = this.moveSpeed * (sprint ? 1.55 : 1) * frameScale;
    const normalizedX = length > 1 ? dx / length : dx;
    const normalizedZ = length > 1 ? dz / length : dz;
    const moved = this._moveWithCollision(normalizedX * speed, normalizedZ * speed,
      this.position.y - this.eyeHeight, this.position.y + 0.2);
    this.position.x = moved.x;
    this.position.z = moved.z;

    this.velocityY -= this.gravity * frameScale;
    this.position.y += this.velocityY * frameScale;
    const groundY = this.getGroundHeightAt(this.position.x, this.position.z) + this.eyeHeight;
    if (this.position.y <= groundY) {
      this.position.y = groundY;
      this.velocityY = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    this._applyCamera();
  }

  _applyCamera() {
    this.camera.position.copy(this.position);
    this.camera.quaternion.setFromEuler(new this.THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('blur', this._onBlur);
    this.renderer.domElement.removeEventListener('click', this._onCanvasClick);
    if (this.joystickElement) this.joystickElement.removeEventListener('pointerdown', this._onJoystickDown);
    if (this.jumpElement) this.jumpElement.removeEventListener('pointerdown', this._onJumpDown);
    if (this._onJoystickMove) window.removeEventListener('pointermove', this._onJoystickMove);
    this.mobileRoot?.remove();
    this.mobileStyle?.remove();
    if (document.pointerLockElement === document.body && document.exitPointerLock) document.exitPointerLock();
  }
}
