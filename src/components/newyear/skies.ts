/** What moves in the sky. */
export type Drift = 'snow' | 'hearts' | 'buds' | 'embers' | 'petals' | 'daisies' | 'glitter' | 'stars' | 'leaves' | 'rain' | 'none';

export interface SkyLook {
  /** From the top of the screen to the horizon. */
  sky: [string, string, string];
  /** The month's light: numbers, the lock button and what falls. */
  light: string;
  drift: Drift;
}

/** Every month has the sky it has in Sweden, from the blue of January to the snow of December. */
export const MONTH_SKIES: SkyLook[] = [
  { sky: ['#0a1a45', '#1f4486', '#6f9fd0'], light: '#d5ebff', drift: 'snow' },
  { sky: ['#2c0b36', '#7a2257', '#cf5f83'], light: '#ffc2d8', drift: 'hearts' },
  { sky: ['#0d3142', '#22695f', '#7fae7d'], light: '#dcf5a6', drift: 'buds' },
  { sky: ['#1f123f', '#6b2445', '#d9632f'], light: '#ffd08a', drift: 'embers' },
  { sky: ['#0b4150', '#1f7a6c', '#8dbb74'], light: '#ffdcec', drift: 'petals' },
  { sky: ['#1a437f', '#5d6fae', '#eaa06c'], light: '#fff0a3', drift: 'daisies' },
  { sky: ['#07497d', '#0d84a5', '#46bfae'], light: '#ffe680', drift: 'glitter' },
  { sky: ['#120f42', '#3f2f86', '#a15a9c'], light: '#ffd76e', drift: 'stars' },
  { sky: ['#3b1522', '#8a3f22', '#cc8a35'], light: '#ffe0a0', drift: 'leaves' },
  { sky: ['#1f0d2c', '#5d1f35', '#b14a21'], light: '#ffb871', drift: 'leaves' },
  { sky: ['#101b2c', '#2b4256', '#5f7a8a'], light: '#cbe7f5', drift: 'rain' },
  { sky: ['#050f2b', '#123f4d', '#2f7a6b'], light: '#ffe39a', drift: 'snow' },
];

/** New Year's Eve, for the welcome and the winner. */
export const NIGHT: SkyLook = { sky: ['#050822', '#151c55', '#4a2a78'], light: '#ffe08a', drift: 'none' };
