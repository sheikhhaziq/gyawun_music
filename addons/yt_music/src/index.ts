import { registerAddon } from '@gyawun/addon-sdk';

import { createYouTubeMusicAddon } from './addon.js';

registerAddon(createYouTubeMusicAddon());

export { createYouTubeMusicAddon };
