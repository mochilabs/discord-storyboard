import { mount } from 'svelte';
import './app.css';
import { PROJECT } from './state/where.ts';

const target = document.getElementById('app')!;
// The editor is large, and the list does not need it.
void (PROJECT ? import('./App.svelte') : import('./Start.svelte')).then(({ default: Page }) => mount(Page, { target }));
