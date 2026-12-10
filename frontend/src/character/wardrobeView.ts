/**
 * 衣櫃 view: dragging the left of the screen turns the game camera round you, half a turn either
 * way from straight in front (`yaw`, −π/2 … π/2). main.ts reads it every frame while the wardrobe is open.
 */
export const wardrobeView = { yaw: 0 };
export const WARDROBE_YAW_LIMIT = Math.PI / 2;
