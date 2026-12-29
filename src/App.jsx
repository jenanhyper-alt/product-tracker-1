
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import "./App.css";

export default function App() {
  const [products, setProducts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [tab, setTab] = useState("dashboard");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    name: "",
    serial_number: "",
    description: "",
  });

  const [companyName, setCompanyName] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [selected, setSelected] = useState([]);
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setMessage("");

    const [p, c] = await Promise.all([
      supabase
        .from("products")
        .select("*, product_movements(id, company_id, sent_at, returned_at, companies(name))")
        .order("created_at", { ascending: false }),
      supabase.from("companies").select("*").order("name"),
    ]);

    if (p.error || c.error) {
      setMessage(p.error?.message || c.error?.message);
      setLoading(false);
      return;
    }

    const withPhotos = await Promise.all(
      (p.data || []).map(async (item) => {
        if (!item.image_path) return { ...item, photoUrl: null };

        const { data } = await supabase.storage
          .from("product-images")
          .createSignedUrl(item.image_path, 3600);

        return { ...item, photoUrl: data?.signedUrl || null };
      })
    );

    setProducts(withPhotos);
    setCompanies(c.data || []);
    setLoading(false);
  }

  function activeMovement(product) {
    return (product.product_movements || []).find(
      (movement) => !movement.returned_at
    );
  }

  const inShop = products.filter((p) => !activeMovement(p));
  const away = products.filter((p) => activeMovement(p));

  async function addProduct(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");

    let imagePath = null;

    if (photo) {
      const safeName = photo.name.replace(/[^a-zA-Z0-9.-]/g, "-");
      imagePath = `${Date.now()}-${safeName}`;

      const { error } = await supabase.storage
        .from("product-images")
        .upload(imagePath, photo);

      if (error) {
        setMessage(error.message);
        setBusy(false);
        return;
      }
    }

    const { error } = await supabase.from("products").insert({
      name: form.name.trim(),
      serial_number: form.serial_number.trim() || null,
      description: form.description.trim() || null,
      image_path: imagePath,
      status: "in_shop",
    });

    if (error) {
      setMessage(error.message);
    } else {
      setForm({ name: "", serial_number: "", description: "" });
      setPhoto(null);
      setMessage("Product added successfully.");
      await loadData();
    }

    setBusy(false);
  }

  async function addCompany(e) {
    e.preventDefault();
    setBusy(true);

    const { error } = await supabase.from("companies").insert({
      name: companyName.trim(),
    });

    if (error) {
      setMessage(error.message);
    } else {
      setCompanyName("");
      setMessage("Company added successfully.");
      await loadData();
    }

    setBusy(false);
  }

  async function sendProducts(e) {
    e.preventDefault();

    if (!companyId || selected.length === 0) {
      setMessage("Choose a company and at least one product.");
      return;
    }

    setBusy(true);
    const sentAt = new Date().toISOString();

    const movements = selected.map((id) => ({
      product_id: id,
      company_id: companyId,
      sent_at: sentAt,
    }));

    const { error } = await supabase
      .from("product_movements")
      .insert(movements);

    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "sent_to_company" })
      .in("id", selected);

    if (updateError) {
      setMessage(updateError.message);
    } else {
      setSelected([]);
      setCompanyId("");
      setMessage("Products sent successfully.");
      await loadData();
    }

    setBusy(false);
  }

  async function returnProduct(movement) {
    if (!window.confirm("Confirm that this product has returned to your shop?")) {
      return;
    }

    setBusy(true);

    const { error } = await supabase
      .from("product_movements")
      .update({ returned_at: new Date().toISOString() })
      .eq("id", movement.id);

    if (error) {
      setMessage(error.message);
      setBusy(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "returned_to_shop" })
      .eq("id", movement.product_id);

    if (updateError) {
      setMessage(updateError.message);
    } else {
      setMessage("Product return recorded.");
      await loadData();
    }

    setBusy(false);
  }

  function date(value) {
    if (!value) return "—";
    return new Date(value).toLocaleDateString();
  }

  function navigate(value) {
    setTab(value);
    setMessage("");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">P</div>
          <div>
            <strong>Product Tracker</strong>
            <small>Management system</small>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <button className={tab === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => navigate("dashboard")}>
          <span>▦</span> Dashboard
        </button>
        <button className={tab === "products" ? "nav-item active" : "nav-item"} onClick={() => navigate("products")}>
          <span>▣</span> All Products
        </button>
        <button className={tab === "add" ? "nav-item active" : "nav-item"} onClick={() => navigate("add")}>
          <span>＋</span> Add Product
        </button>
        <button className={tab === "send" ? "nav-item active" : "nav-item"} onClick={() => navigate("send")}>
          <span>↗</span> Send Products
        </button>
        <button className={tab === "companies" ? "nav-item active" : "nav-item"} onClick={() => navigate("companies")}>
          <span>▤</span> Companies
        </button>

        <div className="sidebar-bottom">
          <span className="online-dot"></span>
          Connected to workspace
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="topbar-label">WORKSPACE / PRODUCT TRACKER</span>
            <h1>
              {tab === "dashboard" && "Dashboard"}
              {tab === "products" && "All Products"}
              {tab === "add" && "Add Product"}
              {tab === "send" && "Send Products"}
              {tab === "companies" && "Companies"}
            </h1>
          </div>
          <button className="refresh-button" onClick={loadData}>↻ Refresh</button>
        </header>

        {message && (
          <div className="notice">
            <span>{message}</span>
            <button onClick={() => setMessage("")}>×</button>
          </div>
        )}

        {loading ? (
          <div className="loading">Loading your records...</div>
        ) : (
          <>
            {tab === "dashboard" && (
              <>
                <div className="welcome">
                  <div>
                    <h2>Welcome back</h2>
                    <p>Here is an overview of your product activity.</p>
                  </div>
                  <button onClick={() => navigate("add")}>＋ Add New Product</button>
                </div>

                <section className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-top"><span>Total Products</span><span className="stat-icon blue">▣</span></div>
                    <strong>{products.length}</strong>
                    <small>All registered products</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>In Your Shop</span><span className="stat-icon green">⌂</span></div>
                    <strong>{inShop.length}</strong>
                    <small>Currently at your location</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>With Companies</span><span className="stat-icon orange">↗</span></div>
                    <strong>{away.length}</strong>
                    <small>Awaiting return</small>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>Companies</span><span className="stat-icon purple">▤</span></div>
                    <strong>{companies.length}</strong>
                    <small>Registered companies</small>
                  </div>
                </section>

                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h2>Products currently with companies</h2>
                      <p>Items sent out and not yet returned.</p>
                    </div>
                    <button className="text-button" onClick={() => navigate("products")}>View all →</button>
                  </div>

                  {away.length === 0 ? (
                    <div className="empty-state">
                      <div className="empty-icon">✓</div>
                      <strong>All products are in your shop</strong>
                      <p>Products sent to companies will appear here.</p>
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr><th>PRODUCT</th><th>COMPANY</th><th>SENT DATE</th><th>STATUS</th><th></th></tr>
                        </thead>
                        <tbody>
                          {away.slice(0, 6).map((p) => {
                            const m = activeMovement(p);
                            return (
                              <tr key={p.id}>
                                <td><strong>{p.name}</strong><small>{p.serial_number || "No serial number"}</small></td>
                                <td>{m?.companies?.name || "—"}</td>
                                <td>{date(m?.sent_at)}</td>
                                <td><span className="pill pending">With company</span></td>
                                <td><button className="small-action" disabled={busy} onClick={() => returnProduct(m)}>Return</button></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="panel">
                  <div className="section-heading">
                    <div><h2>Recently added products</h2><p>Your latest registered items.</p></div>
                    <button className="text-button" onClick={() => navigate("products")}>View all →</button>
                  </div>
                  <ProductList products={products.slice(0, 5)} activeMovement={activeMovement} date={date} />
                </section>
              </>
            )}

            {tab === "products" && (
              <section className="panel">
                <div className="section-heading">
                  <div><h2>All Products</h2><p>Every product registered in your shop.</p></div>
                  <button onClick={() => navigate("add")}>＋ Add Product</button>
                </div>
                <ProductList products={products} activeMovement={activeMovement} date={date} />
              </section>
            )}

            {tab === "add" && (
              <section className="panel form-panel">
                <div className="section-heading">
                  <div><h2>Register a product</h2><p>Record a product received at your shop.</p></div>
                </div>
                <form onSubmit={addProduct}>
                  <label>Product name *</label>
                  <input required value={form.name} placeholder="Enter product name" onChange={(e) => setForm({ ...form, name: e.target.value })} />

                  <label>Serial number / ID</label>
                  <input value={form.serial_number} placeholder="Enter serial number (optional)" onChange={(e) => setForm({ ...form, serial_number: e.target.value })} />

                  <label>Description / Notes</label>
                  <textarea value={form.description} placeholder="Add product details (optional)" onChange={(e) => setForm({ ...form, description: e.target.value })} />

                  <label>Product photo</label>
                  <div className="upload-box">
                    <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
                    <span>{photo ? photo.name : "Choose a product photo"}</span>
                  </div>

                  <button className="primary-button" disabled={busy} type="submit">{busy ? "Saving..." : "Save Product"}</button>
                </form>
              </section>
            )}

            {tab === "send" && (
              <section className="panel form-panel">
                <div className="section-heading">
                  <div><h2>Send products to a company</h2><p>Select one or multiple products for the same company.</p></div>
                </div>
                <form onSubmit={sendProducts}>
                  <label>Choose company *</label>
                  <select required value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                    <option value="">Select a company</option>
                    {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>

                  <label>Select products * <span className="muted">({selected.length} selected)</span></label>
                  <div className="select-products">
                    {inShop.length === 0 ? <p className="muted">No products are currently available in your shop.</p> : inShop.map((p) => (
                      <label className="product-choice" key={p.id}>
                        <input type="checkbox" checked={selected.includes(p.id)} onChange={(e) => setSelected((old) => e.target.checked ? [...old, p.id] : old.filter((id) => id !== p.id))} />
                        <span><strong>{p.name}</strong><small>{p.serial_number || "No serial number"}</small></span>
                      </label>
                    ))}
                  </div>
                  <button className="primary-button" disabled={busy || selected.length === 0 || !companyId} type="submit">{busy ? "Processing..." : `Send ${selected.length || ""} Product${selected.length === 1 ? "" : "s"}`}</button>
                </form>
              </section>
            )}

            {tab === "companies" && (
              <>
                <section className="panel form-panel">
                  <div className="section-heading"><div><h2>Add a company</h2><p>Register a company you send products to.</p></div></div>
                  <form onSubmit={addCompany}>
                    <label>Company name *</label>
                    <input required value={companyName} placeholder="Enter company name" onChange={(e) => setCompanyName(e.target.value)} />
                    <button className="primary-button" disabled={busy} type="submit">{busy ? "Saving..." : "Add Company"}</button>
                  </form>
                </section>

                <section className="panel">
                  <div className="section-heading"><div><h2>Registered companies</h2><p>{companies.length} companies added.</p></div></div>
                  {companies.length === 0 ? <div className="empty-state">No companies added yet.</div> : (
                    <div className="company-grid">
                      {companies.map((c) => (
                        <div className="company-card" key={c.id}>
                          <div className="company-avatar">{c.name.charAt(0).toUpperCase()}</div>
                          <div><strong>{c.name}</strong><small>{products.filter((p) => activeMovement(p)?.company_id === c.id).length} products currently with them</small></div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
        <footer>Product Tracker · Manage your products simply.</footer>
      </main>
    </div>
  );
}

function ProductList({ products, activeMovement, date }) {
  if (products.length === 0) {
    return <div className="empty-state"><strong>No products yet</strong><p>Add your first product to get started.</p></div>;
  }

  return (
    <div className="product-list">
      {products.map((p) => {
        const movement = activeMovement(p);
        return (
          <div className="product-row" key={p.id}>
            {p.photoUrl ? <img src={p.photoUrl} alt={p.name} /> : <div className="product-placeholder">▣</div>}
            <div className="product-info">
              <strong>{p.name}</strong>
              <small>{p.serial_number || "No serial number"} · Added {date(p.created_at)}</small>
              {p.description && <small>{p.description}</small>}
            </div>
            <span className={movement ? "pill pending" : "pill available"}>{movement ? `With ${movement.companies?.name || "company"}` : "In shop"}</span>
          </div>
        );
      })}
    </div>
  );
}
