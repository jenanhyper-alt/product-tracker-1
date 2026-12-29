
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
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      loadData();
    } else {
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
    await supabase.auth.signOut();
    setPage("Dashboard");
    setPassword("");
  }

  async function loadData() {
    setLoading(true);
    setMessage("");

    const [productResult, companyResult, movementResult] =
      await Promise.all([
        supabase.from("products").select("*").order("created_at", {
          ascending: false,
        }),
        supabase.from("companies").select("*").order("name"),
        supabase
          .from("product_movements")
          .select("*")
          .order("sent_at", { ascending: false }),
      ]);

    const error =
      productResult.error || companyResult.error || movementResult.error;

    if (error) {
      setMessage(error.message);
    } else {
      setProducts(productResult.data || []);
      setCompanies(companyResult.data || []);
      setMovements(movementResult.data || []);
    }

    setLoading(false);
  }

  async function addProduct(e) {
    e.preventDefault();
    setMessage("");

    let imagePath = null;

    if (photo) {
      const fileName = `${Date.now()}-${photo.name.replace(/\s/g, "-")}`;
      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(fileName, photo);

      if (uploadError) {
        setMessage(uploadError.message);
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
    loadData();
  }

  async function addCompany(e) {
    e.preventDefault();

    const { error } = await supabase.from("companies").insert({
      name: companyName,
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setCompanyName("");
    setMessage("Company added successfully.");
    loadData();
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

    const availableProducts = products.filter(
      (product) =>
        selectedProducts.includes(product.id) &&
        product.status !== "sent_to_company"
    );

    if (availableProducts.length === 0) {
      setMessage("No available products selected.");
      return;
    }

    const sentAt = new Date().toISOString();

    const records = availableProducts.map((product) => ({
      product_id: product.id,
      company_id: selectedCompany,
      sent_at: sentAt,
    }));

    const { error: movementError } = await supabase
      .from("product_movements")
      .insert(records);

    if (movementError) {
      setMessage(movementError.message);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "sent_to_company" })
      .in(
        "id",
        availableProducts.map((product) => product.id)
      );

    if (updateError) {
      setMessage(updateError.message);
      return;
    }

    setSelectedProducts([]);
    setSelectedCompany("");
    setMessage("Products sent successfully.");
    setPage("All Products");
    loadData();
  }

  async function returnProduct(productId) {
    setMessage("");

    const { data: movement, error: movementError } = await supabase
      .from("product_movements")
      .select("*")
      .eq("product_id", productId)
      .is("returned_at", null)
      .maybeSingle();

    if (movementError || !movement) {
      setMessage(movementError?.message || "Open movement not found.");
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
    loadData();
  }

  async function getPhotoUrl(path) {
    if (!path) return null;

    const { data } = await supabase.storage
      .from("product-images")
      .createSignedUrl(path, 3600);

    return data?.signedUrl || null;
  }

  if (authLoading) {
    return <div className="app-loading">Loading Product Tracker...</div>;
  }

  if (!session) {
    return (
      <main className="auth-screen">
        <form className="auth-card" onSubmit={login}>
          <div className="auth-logo">P</div>
          <h1>Product Tracker</h1>
          <p>Sign in to your administrator account</p>

          {loginError && <div className="auth-error">{loginError}</div>}

          <label>Email address</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Enter your email"
            required
          />

          <label>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            required
          />

          <button type="submit" disabled={loginBusy}>
            {loginBusy ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </main>
    );
  }

  const inShop = products.filter(
    (p) => p.status !== "sent_to_company"
  ).length;

  const withCompany = products.filter(
    (p) => p.status === "sent_to_company"
  ).length;

  const returned = products.filter(
    (p) => p.status === "returned_to_shop"
  ).length;

  const activeProducts = products.filter(
    (p) => p.status !== "sent_to_company"
  );

  const companyFor = (companyId) =>
    companies.find((c) => c.id === companyId)?.name || "Unknown company";

  return (
    <div className="tracker">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">P</div>
          <div>
            <strong>Product Tracker</strong>
            <small>Administrator</small>
          </div>
        </div>

        <nav>
          {["Dashboard", "All Products", "Add Product", "Send Products", "Companies"].map(
            (item) => (
              <button
                key={item}
                className={page === item ? "nav-link active" : "nav-link"}
                onClick={() => {
                  setPage(item);
                  setMessage("");
                }}
              >
                {item}
              </button>
            )
          )}
        </nav>

        <button className="logout-button" onClick={logout}>
          Log out
        </button>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <h2>{page}</h2>
            <p>Manage your products and company movements</p>
          </div>
          <button className="refresh-button" onClick={loadData}>
            Refresh
          </button>
        </header>

        {message && <div className="notice">{message}</div>}
        {loading && <p>Loading records...</p>}

        {page === "Dashboard" && (
          <>
            <section className="stats-grid">
              <div className="stat-card">
                <span>Total products</span>
                <strong>{products.length}</strong>
              </div>
              <div className="stat-card">
                <span>In shop</span>
                <strong>{inShop}</strong>
              </div>
              <div className="stat-card">
                <span>With companies</span>
                <strong>{withCompany}</strong>
              </div>
              <div className="stat-card">
                <span>Returned</span>
                <strong>{returned}</strong>
              </div>
            </section>

            <section className="panel">
              <div className="panel-heading">
                <h3>Recent products</h3>
                <button onClick={() => setPage("All Products")}>
                  View all
                </button>
              </div>
              <ProductTable
                products={products.slice(0, 5)}
                companies={companies}
                onReturn={returnProduct}
                getPhotoUrl={getPhotoUrl}
              />
            </section>
          </>
        )}

        {page === "All Products" && (
          <section className="panel">
            <div className="panel-heading">
              <h3>All products</h3>
              <button onClick={() => setPage("Add Product")}>
                + Add product
              </button>
            </div>
            <ProductTable
              products={products}
              companies={companies}
              onReturn={returnProduct}
              getPhotoUrl={getPhotoUrl}
            />
          </section>
        )}

        {page === "Add Product" && (
          <section className="panel form-panel">
            <h3>Add a new product</h3>
            <form onSubmit={addProduct}>
              <label>Product name *</label>
              <input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                required
                placeholder="Enter product name"
              />

              <label>Serial number</label>
              <input
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="Enter serial number"
              />

              <label>Description</label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Product details"
                rows="4"
              />

              <label>Product photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPhoto(e.target.files?.[0] || null)}
              />

              <button type="submit">Save product</button>
            </form>
          </section>
        )}

        {page === "Send Products" && (
          <section className="panel form-panel">
            <h3>Send products to a company</h3>
            <form onSubmit={sendProducts}>
              <label>Select company *</label>
              <select
                value={selectedCompany}
                onChange={(e) => setSelectedCompany(e.target.value)}
                required
              >
                <option value="">Choose a company</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>

              <label>Select products *</label>
              <div className="selection-list">
                {activeProducts.map((product) => (
                  <label className="selection-item" key={product.id}>
                    <input
                      type="checkbox"
                      checked={selectedProducts.includes(product.id)}
                      onChange={() => toggleProduct(product.id)}
                    />
                    <span>{product.name}</span>
                    {product.serial_number && (
                      <small>{product.serial_number}</small>
                    )}
                  </label>
                ))}
                {activeProducts.length === 0 && (
                  <p>No products available to send.</p>
                )}
              </div>

              <button type="submit">Send selected products</button>
            </form>
          </section>
        )}

        {page === "Companies" && (
          <section className="panel">
            <h3>Companies</h3>

            <form className="company-form" onSubmit={addCompany}>
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Enter company name"
                required
              />
              <button type="submit">Add company</button>
            </form>

            <div className="company-list">
              {companies.map((company) => (
                <div className="company-item" key={company.id}>
                  <strong>{company.name}</strong>
                  <span>
                    {movements.filter(
                      (m) =>
                        m.company_id === company.id && !m.returned_at
                    ).length}{" "}
                    active products
                  </span>
                </div>
              ))}
              {companies.length === 0 && <p>No companies added yet.</p>}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function ProductTable({ products, companies, onReturn, getPhotoUrl }) {
  const [photoUrls, setPhotoUrls] = useState({});

  useEffect(() => {
    let active = true;

    async function loadPhotos() {
      const entries = await Promise.all(
        products
          .filter((p) => p.image_path)
          .map(async (p) => [p.id, await getPhotoUrl(p.image_path)])
      );

      if (active) {
        setPhotoUrls((current) => ({
          ...current,
          ...Object.fromEntries(entries),
        }));
      }
    }

    loadPhotos();
    return () => {
      active = false;
    };
  }, [products, getPhotoUrl]);

  function companyName(productId) {
    const movement = window.__unused;
    return movement ? "" : "";
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Serial number</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td>
                <div className="product-cell">
                  {photoUrls[product.id] && (
                    <img src={photoUrls[product.id]} alt="" />
                  )}
                  <div>
                    <strong>{product.name}</strong>
                    {product.description && (
                      <small>{product.description}</small>
                    )}
                  </div>
                </div>
              </td>
              <td>{product.serial_number || "—"}</td>
              <td>
                <span
                  className={
                    product.status === "sent_to_company"
                      ? "status sent"
                      : "status available"
                  }
                >
                  {product.status === "sent_to_company"
                    ? "With company"
                    : product.status === "returned_to_shop"
                    ? "Returned"
                    : "In shop"}
                </span>
              </td>
              <td>
                {product.status === "sent_to_company" ? (
                  <button
                    className="return-button"
                    onClick={() => onReturn(product.id)}
                  >
                    Mark returned
                  </button>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
          {products.length === 0 && (
            <tr>
              <td colSpan="4" className="empty-state">
                No products found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
