import { render } from 'preact';
import { App } from './ui/App';
import { boot } from './ui/store';
import './ui/styles.css';

render(<App />, document.getElementById('app')!);
boot();
