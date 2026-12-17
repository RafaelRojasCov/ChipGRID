import { setLocale } from './i18n';

// The tests read Spanish texts: the language does not depend on the machine running them.
setLocale('es', { persist: false });
