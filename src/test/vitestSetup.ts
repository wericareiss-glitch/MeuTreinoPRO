/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ensureLanguageLoaded } from '../utils/i18n';

// Preload default PT locale for synchronous component tests without bundling PT statically in production.
await ensureLanguageLoaded('pt');
