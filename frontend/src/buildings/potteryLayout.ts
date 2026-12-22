// Glazed bays in the B104 corridor wall; the former stair-side passage stays sealed.
export const potteryShift = 2.5;
export const studioBays = [[19.45,20.43],[22.4,26.05],[27.20,33.0]] as const;
export const potteryBays = studioBays.map(([a,b])=>[a+potteryShift,b+potteryShift] as const);
