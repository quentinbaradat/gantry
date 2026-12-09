// Entry point of the standalone editor (dist/gantt.html).
// Importing the legacy scope runs its sections in order (they register their event
// listeners at load time); then the app boots and the debug surface is installed,
// in the order the original script did it.
import { boot } from '../legacy/scope.js';
import { installDebugApi } from './debug-api';

boot();
installDebugApi();
