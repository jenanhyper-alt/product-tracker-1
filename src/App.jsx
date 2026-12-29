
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

  const [editingProduct, setEditingProduct] = useState(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSerial, setEditSerial] = useState("");
  const [editPhoto, setEditPhoto] = useState(null);
  const [selectedHistoryProduct, setSelectedHistoryProduct] =
    useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setLoginError(error.message);
      setSession(data?.session || null);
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

  async function uploadPhoto(file) {
    if (!file) return null;

    if (!file.type.startsWith("image/")) {
      throw new Error("Please select an image file.");
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const fileName = `${Date.now()}-${safeName}`;

    const { data, error } = await supabase.storage
      .from("product-images")
      .upload(fileName, file);

    if (error) throw error;

    return data.path;
  }

  async function addProduct(e) {
    e.preventDefault();
    setMessage("");

    try {
      const imagePath = photo ? await uploadPhoto(photo) : null;

      const { error } = await supabase.from("products").insert({
        name: productName.trim(),
        description: description.trim(),
        serial_number: serialNumber.trim(),
        image_path: imagePath,
        status: "in_shop",
      });

      if (error) throw error;

      setProductName("");
      setDescription("");
      setSerialNumber("");
      setPhoto(null);
      e.target.reset();

      setMessage("Product added successfully.");
      setPage("All Products");
      await loadData();
    } catch (error) {
      setMessage(error.message);
    }
  }

  async function addCompany(e) {
    e.preventDefault();
    setMessage("");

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
      (p) =>
        selectedProducts.includes(p.id) &&
        p.status !== "sent_to_company"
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
      setMessage(
        "Movement was recorded, but product status could not be updated: " +
          updateError.message
      );
      await loadData();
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
      setMessage(error?.message || "Active movement not found.");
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
      setMessage(
        "Return date saved, but product status could not be updated: " +
          productError.message
      );
      await loadData();
      return;
    }

    setMessage("Product marked as returned.");
    await loadData();
  }

  function startEdit(product) {
    setEditingProduct(product);
    setEditName(product.name || "");
    setEditDescription(product.description || "");
    setEditSerial(product.serial_number || "");
    setEditPhoto(null);
    setMessage("");
    setPage("Edit Product");
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editingProduct) return;

    setMessage("");

    try {
      let imagePath = editingProduct.image_path || null;

      if (editPhoto) {
        imagePath = await uploadPhoto(editPhoto);
      }

      const { error } = await supabase
        .from("products")
        .update({
          name: editName.trim(),
          description: editDescription.trim(),
          serial_number: editSerial.trim(),
          image_path: imagePath,
        })
        .eq("id", editingProduct.id);

      if (error) throw error;

      setEditingProduct(null);
      setEditPhoto(null);
      setMessage("Product updated successfully.");
      setPage("All Products");
      await loadData();
    } catch (error) {
      setMessage(error.message);
    }
  }

  // DELETE PRODUCT AND ALL ITS MOVEMENT HISTORY
  async function deleteProduct(product) {
    const historyCount = movements.filter(
      (m) => m.product_id === product.id
    ).length;

    const confirmed = window.confirm(
      `Delete "${product.name}" permanently?\n\n` +
        `This will also delete ${historyCount} movement record(s) ` +
        `and its stored photo.\n\n` +
        "This action cannot be undone."
    );

    if (!confirmed) return;

    setMessage("");

    // First, delete all movement records for this product.
    const { error: movementError } = await supabase
      .from("product_movements")
      .delete()
      .eq("product_id", product.id);

    if (movementError) {
      setMessage(
        "Could not delete movement history: " + movementError.message
      );
      return;
    }

    // Next, delete the product itself.
    const { error: productError } = await supabase
      .from("products")
      .delete()
      .eq("id", product.id);

    if (productError) {
      setMessage(
        "Movement history was deleted, but the product could not be deleted: " +
          productError.message
      );
      await loadData();
      return;
    }

    // Finally, remove the product photo from Supabase Storage.
    if (product.image_path) {
      const { error: storageError } = await supabase.storage
        .from("product-images")
        .remove([product.image_path]);

      if (storageError) {
        setMessage(
          "Product and history deleted, but its photo could not be removed: " +
            storageError.message
        );
        await loadData();
        return;
      }
    }

    if (selectedHistoryProduct?.id === product.id) {
      setSelectedHistoryProduct(null);
      setPage("All Products");
    }

    setMessage(
      `Product "${product.name}" and its movement history deleted successfully.`
    );

    await loadData();
  }

  async function getPhotoUrl(path) {
    if (!path) return null;

    const { data, error } = await supabase.storage
      .from("product-images")
      .createSignedUrl(path, 3600);

    if (error) return null;
    return data?.signedUrl || null;
  }

  function companyFor(companyId) {
    return (
      companies.find((c) => c.id === companyId)?.name ||
      "Unknown company"
    );
  }

  function productHistory(productId) {
    return movements.filter((m) => m.product_id === productId);
  }

  function showHistory(product) {
    setSelectedHistoryProduct(product);
    setPage("Product History");
    setMessage("");
  }

  function formatDate(value) {
    if (!value) return "—";

    return new Date(value).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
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

  const navigation = [
    "Dashboard",
    "All Products",
    "Add Product",
    "Send Products",
    "Companies",
    "Movement History",
  ];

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
          {navigation.map((item) => (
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
          ))}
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
                onReturn={returnProduct}
                onEdit={startEdit}
                onDelete={deleteProduct}
                onHistory={showHistory}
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
              onReturn={returnProduct}
              onEdit={startEdit}
              onDelete={deleteProduct}
              onHistory={showHistory}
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
                onChange={(e) =>
                  setPhoto(e.target.files?.[0] || null)
                }
              />

              <button type="submit">Save product</button>
            </form>
          </section>
        )}

        {page === "Edit Product" && editingProduct && (
          <section className="panel form-panel">
            <div className="panel-heading">
              <h3>Edit product</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingProduct(null);
                  setPage("All Products");
                }}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={saveEdit}>
              <label>Product name *</label>
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />

              <label>Serial number</label>
              <input
                value={editSerial}
                onChange={(e) => setEditSerial(e.target.value)}
              />

              <label>Description</label>
              <textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows="4"
              />

              <label>Replace product photo</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) =>
                  setEditPhoto(e.target.files?.[0] || null)
                }
              />

              <p className="form-help">
                Leave the photo field empty to keep the existing photo.
              </p>

              <button type="submit">Save changes</button>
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
                    {
                      movements.filter(
                        (m) =>
                          m.company_id === company.id && !m.returned_at
                      ).length
                    }{" "}
                    active products
                  </span>
                </div>
              ))}

              {companies.length === 0 && (
                <p>No companies added yet.</p>
              )}
            </div>
          </section>
        )}

        {page === "Movement History" && (
          <section className="panel">
            <div className="panel-heading">
              <h3>All movement records</h3>
              <span>{movements.length} records</span>
            </div>

            <MovementTable
              movements={movements}
              products={products}
              companyFor={companyFor}
              formatDate={formatDate}
              onHistory={showHistory}
            />
          </section>
        )}

        {page === "Product History" && selectedHistoryProduct && (
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h3>{selectedHistoryProduct.name}</h3>
                <p>
                  Serial number:{" "}
                  {selectedHistoryProduct.serial_number || "—"}
                </p>
              </div>
              <button onClick={() => setPage("All Products")}>
                Back to products
              </button>
            </div>

            <MovementTable
              movements={productHistory(selectedHistoryProduct.id)}
              products={products}
              companyFor={companyFor}
              formatDate={formatDate}
              onHistory={showHistory}
              hideProduct
            />
          </section>
        )}
      </main>
    </div>
  );
}

function ProductTable({
  products,
  onReturn,
  onEdit,
  onDelete,
  onHistory,
  getPhotoUrl,
}) {
  const [photoUrls, setPhotoUrls] = useState({});

  useEffect(() => {
    let active = true;

    async function loadPhotos() {
      const entries = await Promise.all(
        products
          .filter((p) => p.image_path)
          .map(async (p) => [
            p.id,
            await getPhotoUrl(p.image_path),
          ])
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

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Serial number</th>
            <th>Status</th>
            <th>Actions</th>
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
                <div className="product-actions">
                  <button
                    type="button"
                    onClick={() => onEdit(product)}
                  >
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => onHistory(product)}
                  >
                    History
                  </button>

                  {product.status === "sent_to_company" && (
                    <button
                      type="button"
                      className="return-button"
                      onClick={() => onReturn(product.id)}
                    >
                      Mark returned
                    </button>
                  )}

                  <button
                    type="button"
                    className="delete-button"
                    onClick={() => onDelete(product)}
                  >
                    Delete
                  </button>
                </div>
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

function MovementTable({
  movements,
  products,
  companyFor,
  formatDate,
  onHistory,
  hideProduct = false,
}) {
  const productFor = (productId) =>
    products.find((p) => p.id === productId);

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {!hideProduct && <th>Product</th>}
            <th>Company</th>
            <th>Date sent</th>
            <th>Date returned</th>
            <th>Status</th>
          </tr>
        </thead>

        <tbody>
          {movements.map((movement) => {
            const product = productFor(movement.product_id);

            return (
              <tr key={movement.id}>
                {!hideProduct && (
                  <td>
                    {product ? (
                      <button
                        type="button"
                        onClick={() => onHistory(product)}
                      >
                        {product.name}
                      </button>
                    ) : (
                      "Product unavailable"
                    )}
                    {product?.serial_number && (
                      <small className="history-serial">
                        {product.serial_number}
                      </small>
                    )}
                  </td>
                )}

                <td>{companyFor(movement.company_id)}</td>
                <td>{formatDate(movement.sent_at)}</td>
                <td>{formatDate(movement.returned_at)}</td>
                <td>
                  <span
                    className={
                      movement.returned_at
                        ? "status available"
                        : "status sent"
                    }
                  >
                    {movement.returned_at ? "Returned" : "With company"}
                  </span>
                </td>
              </tr>
            );
          })}

          {movements.length === 0 && (
            <tr>
              <td colSpan={hideProduct ? 4 : 5} className="empty-state">
                No movement history found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
