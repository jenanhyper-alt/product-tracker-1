
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import "./App.css";

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  const [products, setProducts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [movements, setMovements] = useState([]);
  const [page, setPage] = useState("Dashboard");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const [productName, setProductName] = useState("");
  const [description, setDescription] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [photo, setPhoto] = useState(null);

  const [companyName, setCompanyName] = useState("");
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState("");

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setAuthLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session) loadData();
    else {
      setProducts([]);
      setCompanies([]);
      setMovements([]);
    }
  }, [session]);

  async function login(e) {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError("");

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) setLoginError(error.message);
    setLoginBusy(false);
  }

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) setMessage(error.message);
    setPage("Dashboard");
    setPassword("");
  }

  async function loadData() {
    setLoading(true);
    setMessage("");

    const [p, c, m] = await Promise.all([
      supabase.from("products").select("*").order("created_at", {
        ascending: false,
      }),
      supabase.from("companies").select("*").order("name"),
      supabase.from("product_movements").select("*").order("sent_at", {
        ascending: false,
      }),
    ]);

    const error = p.error || c.error || m.error;

    if (error) {
      setMessage(error.message);
    } else {
      setProducts(p.data || []);
      setCompanies(c.data || []);
      setMovements(m.data || []);
    }

    setLoading(false);
  }

  async function addProduct(e) {
    e.preventDefault();
    setMessage("");

    let imagePath = null;

    if (photo) {
      const fileName = `${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;

      const { error } = await supabase.storage
        .from("product-images")
        .upload(fileName, photo);

      if (error) {
        setMessage(error.message);
        return;
      }

      imagePath = fileName;
    }

    const { error } = await supabase.from("products").insert({
      name: productName,
      description,
      serial_number: serialNumber,
      image_path: imagePath,
      status: "in_shop",
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setProductName("");
    setDescription("");
    setSerialNumber("");
    setPhoto(null);
    setMessage("Product added successfully.");
    setPage("All Products");
    await loadData();
  }

  async function addCompany(e) {
    e.preventDefault();

    const { error } = await supabase.from("companies").insert({
      name: companyName.trim(),
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setCompanyName("");
    setMessage("Company added successfully.");
    await loadData();
  }

  function toggleProduct(id) {
    setSelectedProducts((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  async function sendProducts(e) {
    e.preventDefault();
    setMessage("");

    if (!selectedCompany || selectedProducts.length === 0) {
      setMessage("Select a company and at least one product.");
      return;
    }

    const available = products.filter(
      (p) => selectedProducts.includes(p.id) && p.status !== "sent_to_company"
    );

    if (!available.length) {
      setMessage("No available products selected.");
      return;
    }

    const sentAt = new Date().toISOString();

    const { error: movementError } = await supabase
      .from("product_movements")
      .insert(
        available.map((p) => ({
          product_id: p.id,
          company_id: selectedCompany,
          sent_at: sentAt,
        }))
      );

    if (movementError) {
      setMessage(movementError.message);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "sent_to_company" })
      .in("id", available.map((p) => p.id));

    if (updateError) {
      setMessage(updateError.message);
      return;
    }

    setSelectedProducts([]);
    setSelectedCompany("");
    setMessage("Products sent successfully.");
    setPage("All Products");
    await loadData();
  }

  async function returnProduct(productId) {
    setMessage("");

    const { data: movement, error } = await supabase
      .from("product_movements")
      .select("*")
      .eq("product_id", productId)
      .is("returned_at", null)
      .maybeSingle();

    if (error || !movement) {
      setMessage(error?.message || "Active company movement not found.");
      return;
    }

    const { error: returnError } = await supabase
      .from("product_movements")
      .update({ returned_at: new Date().toISOString() })
      .eq("id", movement.id);

    if (returnError) {
      setMessage(returnError.message);
      return;
    }

    const { error: productError } = await supabase
      .from("products")
      .update({ status: "returned_to_shop" })
      .eq("id", productId);

    if (productError) {
      setMessage(productError.message);
      return;
    }

    setMessage("Product marked as returned.");
    await loadData();
  }

  if (authLoading) {
    return <div className="loading-screen">Loading website...</div>;
  }

  if (!session) {
    return (
      <main className="login-screen">
        <form className="login-card" onSubmit={login}>
          <div className="login-logo">P</div>
          <h1>Product Tracker</h1>
          <p>Administrator sign in</p>

          {loginError && <div className="error-message">{loginError}</div>}

          <label>Email address</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your admin email"
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            required
          />

          <button className="primary-button" disabled={loginBusy}>
            {loginBusy ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </main>
    );
  }

  const inShop = products.filter((p) => p.status !== "sent_to_company").length;
  const withCompany = products.filter(
    (p) => p.status === "sent_to_company"
  ).length;
  const returned = products.filter(
    (p) => p.status === "returned_to_shop"
  ).length;

  const availableProducts = products.filter(
    (p) => p.status !== "sent_to_company"
  );

  const navItems = [
    "Dashboard",
    "All Products",
    "Add Product",
    "Send Products",
    "Companies",
  ];

  return (
    <div className="website">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">P</div>
          <div>
            <strong>Product Tracker</strong>
            <span>ADMINISTRATOR</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>
        <nav>
          {navItems.map((item) => (
            <button
              key={item}
              className={`nav-button ${page === item ? "selected" : ""}`}
              onClick={() => {
                setPage(item);
                setMessage("");
              }}
            >
              {item === "Dashboard" ? "▦" :
               item === "All Products" ? "▤" :
               item === "Add Product" ? "+" :
               item === "Send Products" ? "↗" : "▣"}
              <span>{item}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="admin-info">
            <div className="avatar">A</div>
            <div>
              <strong>Administrator</strong>
              <span>Private account</span>
            </div>
          </div>
          <button className="logout-button" onClick={logout}>
            ↪ <span>Log out</span>
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <div className="eyebrow">YOUR WORKSPACE</div>
            <h1>{page}</h1>
          </div>
          <button className="secondary-button" onClick={loadData}>
            ↻ Refresh
          </button>
        </header>

        <div className="content">
          {message && <div className="notice">{message}</div>}
          {loading && <div className="loading-note">Updating records...</div>}

          {page === "Dashboard" && (
            <>
              <div className="welcome">
                <div>
                  <span>OVERVIEW</span>
                  <h2>Welcome back</h2>
                  <p>Here is the current status of your products.</p>
                </div>
                <button
                  className="primary-button"
                  onClick={() => setPage("Add Product")}
                >
                  + Add product
                </button>
              </div>

              <section className="stats-grid">
                <Stat title="Total products" value={products.length} symbol="▤" />
                <Stat title="Currently in shop" value={inShop} symbol="⌂" />
                <Stat title="With companies" value={withCompany} symbol="↗" />
                <Stat title="Returned products" value={returned} symbol="↩" />
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <h3>Recent products</h3>
                    <p>Your latest product records</p>
                  </div>
                  <button className="text-button" onClick={() => setPage("All Products")}>
                    View all →
                  </button>
                </div>
                <ProductTable
                  products={products.slice(0, 5)}
                  companies={companies}
                  movements={movements}
                  onReturn={returnProduct}
                />
              </section>
            </>
          )}

          {page === "All Products" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h3>All products</h3>
                  <p>Manage products recorded in your shop</p>
                </div>
                <button className="primary-button" onClick={() => setPage("Add Product")}>
                  + Add product
                </button>
              </div>
              <ProductTable
                products={products}
                companies={companies}
                movements={movements}
                onReturn={returnProduct}
              />
            </section>
          )}

          {page === "Add Product" && (
            <section className="panel form-panel">
              <div className="panel-heading">
                <div>
                  <h3>Add a product</h3>
                  <p>Enter the product details below</p>
                </div>
              </div>
              <form onSubmit={addProduct}>
                <label>Product name *</label>
                <input value={productName} onChange={(e) => setProductName(e.target.value)} required placeholder="Enter product name" />

                <label>Serial number</label>
                <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="Enter serial number" />

                <label>Description</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows="4" placeholder="Additional details (optional)" />

                <label>Product photo</label>
                <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />

                {photo && <p className="file-note">Selected: {photo.name}</p>}

                <button className="primary-button" type="submit">Save product</button>
              </form>
            </section>
          )}

          {page === "Send Products" && (
            <section className="panel form-panel">
              <div className="panel-heading">
                <div>
                  <h3>Send products to a company</h3>
                  <p>Select a company and the products being sent</p>
                </div>
              </div>
              <form onSubmit={sendProducts}>
                <label>Company *</label>
                <select value={selectedCompany} onChange={(e) => setSelectedCompany(e.target.value)} required>
                  <option value="">Choose a company</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>

                <label>Products *</label>
                <div className="selection-list">
                  {availableProducts.map((p) => (
                    <label className="selection-item" key={p.id}>
                      <input type="checkbox" checked={selectedProducts.includes(p.id)} onChange={() => toggleProduct(p.id)} />
                      <span>{p.name}</span>
                      <small>{p.serial_number || "No serial number"}</small>
                    </label>
                  ))}
                  {availableProducts.length === 0 && <p>No products available to send.</p>}
                </div>

                <button className="primary-button" type="submit">Confirm and send products</button>
              </form>
            </section>
          )}

          {page === "Companies" && (
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h3>Companies</h3>
                  <p>Companies that receive your products</p>
                </div>
              </div>

              <form className="company-form" onSubmit={addCompany}>
                <input value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Enter company name" required />
                <button className="primary-button" type="submit">+ Add company</button>
              </form>

              <div className="company-list">
                {companies.map((company) => (
                  <div className="company-row" key={company.id}>
                    <div className="company-icon">C</div>
                    <div className="company-details">
                      <strong>{company.name}</strong>
                      <span>
                        {movements.filter((m) => m.company_id === company.id && !m.returned_at).length} active products
                      </span>
                    </div>
                  </div>
                ))}
                {companies.length === 0 && <p>No companies added yet.</p>}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

function Stat({ title, value, symbol }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{title}</span>
        <div className="stat-symbol">{symbol}</div>
      </div>
      <strong>{value}</strong>
    </div>
  );
}

function ProductTable({ products, companies, movements, onReturn }) {
  if (!products.length) {
    return <div className="empty-state">No products found.</div>;
  }

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>PRODUCT</th>
            <th>SERIAL NUMBER</th>
            <th>COMPANY</th>
            <th>STATUS</th>
            <th>ACTION</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => {
            const movement = movements.find(
              (m) => m.product_id === product.id && !m.returned_at
            );
            const company = companies.find(
              (c) => c.id === movement?.company_id
            );

            return (
              <ProductRow
                key={product.id}
                product={product}
                company={company}
                onReturn={onReturn}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ProductRow({ product, company, onReturn }) {
  const [photoUrl, setPhotoUrl] = useState("");

  useEffect(() => {
    let active = true;

    async function loadPhoto() {
      if (!product.image_path) return;

      const { data, error } = await supabase.storage
        .from("product-images")
        .createSignedUrl(product.image_path, 3600);

      if (active && !error) setPhotoUrl(data?.signedUrl || "");
    }

    loadPhoto();
    return () => { active = false; };
  }, [product.image_path]);

  return (
    <tr>
      <td>
        <div className="product-cell">
          {photoUrl ? (
            <img src={photoUrl} alt={product.name} />
          ) : (
            <div className="product-placeholder">P</div>
          )}
          <div>
            <strong>{product.name}</strong>
            {product.description && <small>{product.description}</small>}
          </div>
        </div>
      </td>
      <td>{product.serial_number || "—"}</td>
      <td>{company?.name || "—"}</td>
      <td>
        <span className={`status ${product.status === "sent_to_company" ? "status-sent" : "status-shop"}`}>
          {product.status === "sent_to_company" ? "With company" :
           product.status === "returned_to_shop" ? "Returned" : "In shop"}
        </span>
      </td>
      <td>
        {product.status === "sent_to_company" ? (
          <button className="return-button" onClick={() => onReturn(product.id)}>
            Mark returned
          </button>
        ) : "—"}
      </td>
    </tr>
  );
}
