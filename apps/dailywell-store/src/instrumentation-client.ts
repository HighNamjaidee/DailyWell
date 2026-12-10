import { getActualSession } from './lib/api';
import { applyCachedTheme } from './lib/theme';

const session = getActualSession();
if (session?.user.shopCode) {
  applyCachedTheme(document.documentElement, session.user.shopCode);
}
