import { Navigate, Route, Routes } from "react-router-dom";

import DemoNote from "./components/DemoNote.jsx";
import Header from "./components/Header.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import SearchPage from "./pages/SearchPage.jsx";

export default function App() {
  return (
    <div className="app">
      <Header />
      {__DEMO__ && <DemoNote />}
      <main className="app-main">
        <Routes>
          <Route path="/" element={<SearchPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
