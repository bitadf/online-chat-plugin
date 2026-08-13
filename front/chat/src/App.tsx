import './App.css'
import "./styles/theme.css";
import './index.css'

import ChatPlugin from './wrapper/ChatPlugin';


function App() {


return (
  <div dir='rtl'
  className="min-h-screen
   bg-gradient-to-br from-background-from to-background-to
    text-foreground">

    <ChatPlugin/>
   
  </div>
);
}

export default App
