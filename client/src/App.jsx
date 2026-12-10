import { Route, Switch } from 'wouter';
import Navbar from './components/Navbar.jsx';
import TerminalPage from './pages/TerminalPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import LoginPage from './pages/LoginPage.jsx';

export default function App() {
  return (
    <div className="min-vh-100 d-flex flex-column bg-body">
      <Navbar />
      <main className="container-fluid py-3 flex-grow-1">
        <Switch>
          <Route path="/" component={TerminalPage} />
          <Route path="/history" component={HistoryPage} />
          <Route path="/login">{() => <LoginPage defaultMode="login" />}</Route>
          <Route path="/register">{() => <LoginPage defaultMode="register" />}</Route>
          <Route>
            <div className="alert alert-warning mb-0">404 — Page not found</div>
          </Route>
        </Switch>
      </main>
    </div>
  );
}
