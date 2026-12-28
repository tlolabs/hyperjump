type Point = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;

// Only the finger that started aiming can steer or fire on release. The
// remaining fingers are free to operate the cockpit buttons.
export class Drag {
  private pointer: { id: number; x: number; y: number; travel: number } | null = null;

  start({ pointerId, clientX, clientY }: Point) {
    if (this.pointer) return false;
    this.pointer = { id: pointerId, x: clientX, y: clientY, travel: 0 };
    return true;
  }

  move({ pointerId, clientX, clientY }: Point, look: (dx: number, dy: number) => void) {
    const p = this.pointer;
    if (!p || p.id !== pointerId) return;
    const dx = clientX - p.x;
    const dy = clientY - p.y;
    p.x = clientX;
    p.y = clientY;
    p.travel += Math.hypot(dx, dy);
    look(dx, dy);
  }

  finish(id: number, type: string) {
    if (this.pointer?.id !== id) return false;
    const tap = type === 'pointerup' && this.pointer.travel < 5;
    this.cancel();
    return tap;
  }

  cancel() {
    this.pointer = null;
  }
}
