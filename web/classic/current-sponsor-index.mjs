// The saved sponsors of the assembly that is current when the page or feed starts; see
// current-bill-index.mjs. Loaded only where sponsors are shown, never on every page.
import {currentAssembly} from './assembly-lifecycle.mjs';
const GA=currentAssembly();
export default GA===104?(await import('./sponsor-index-data.mjs')).default:GA===105?(await import('./sponsor-index-data-105.mjs')).default:{version:1,ga:GA,gaId:null,sessionId:null,strings:[],records:{}};
