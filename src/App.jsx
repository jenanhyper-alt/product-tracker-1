
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import "./App.css";

export default function App() {
  const [products, setProducts] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("products");
  const [message, setMessage] = useState("");

  const [product, setProduct] = useState({
    name: "",
    description: "",
    serial_number: "",
  });

  const [companyName, setCompanyName] = useState("");
  const [selectedCompany, setSelectedCompany] = useState("");
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [photo, setPhoto] = useState(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);

    const [productResult, companyResult] = await Promise.all([
      supabase
        .from("products")
        .select("*, product_movements(*, companies(name))")
        .order("created_at", { ascending: false }),
      supabase.from("companies").select("*").order("name"),
    ]);

    if (productResult.error || companyResult.error) {
      setMessage(
        productResult.error?.message || companyResult.error?.message
      );
    } else {
      setProducts(productResult.data || []);
      setCompanies(companyResult.data || []);
    }

    setLoading(false);
  }

  function currentMovement(item) {
    return (item.product_movements || []).find(
      (movement) => !movement.returned_at
    );
  }

  async function addProduct(event) {
    event.preventDefault();
    setMessage("");

    let imagePath = null;

    if (photo) {
      const fileName = `${Date.now()}-${photo.name.replace(/[^a-zA-Z0-9.-]/g, "-")}`;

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
      ...product,
      image_path: imagePath,
      status: "in_shop",
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setProduct({ name: "", description: "", serial_number: "" });
    setPhoto(null);
    setMessage("Product added successfully.");
    loadData();
  }

  async function addCompany(event) {
    event.preventDefault();

    const { error } = await supabase.from("companies").insert({
      name: companyName.trim(),
    });

    if (error) {
      setMessage(error.message);
      return;
    }

    setCompanyName("");
    setMessage("Company added successfully.");
    loadData();
  }

  async function sendProducts(event) {
    event.preventDefault();

    if (!selectedCompany || selectedProducts.length === 0) {
      setMessage("Select a company and at least one product.");
      return;
    }

    const now = new Date().toISOString();

    const movements = selectedProducts.map((productId) => ({
      product_id: productId,
      company_id: selectedCompany,
      sent_at: now,
    }));

    const { error } = await supabase
      .from("product_movements")
      .insert(movements);

    if (error) {
      setMessage(error.message);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "sent_to_company" })
      .in("id", selectedProducts);

    if (updateError) {
      setMessage(updateError.message);
      return;
    }

    setSelectedProducts([]);
    setSelectedCompany("");
    setMessage("Products sent successfully.");
    loadData();
  }

  async function returnProduct(movement) {
    const { error } = await supabase
      .from("product_movements")
      .update({ returned_at: new Date().toISOString() })
      .eq("id", movement.id);

    if (error) {
      setMessage(error.message);
      return;
    }

    const { error: updateError } = await supabase
      .from("products")
      .update({ status: "returned_to_shop" })
      .eq("id", movement.product_id);

    if (updateError) {
      setMessage(updateError.message);
      return;
    }

    setMessage("Product return recorded.");
    loadData();
  }

  async function getPhoto(path) {
    if (!path) return null;

    const { data } = await supabase.storage
      .from("product-images")
      .createSignedUrl(path, 3600);

    return data?.signedUrl || null;
  }

  const inShop = products.filter((p) => p.status !== "sent_to_company");
  const withCompany = products.filter((p) => p.status === "sent_to_company");

  return (
    <main className="app">
      <header className="header">
        <div>
          <h1>Product Tracker</h1>
          <p>Track products received, sent and returned.</p>
        </div>
        <button onClick={loadData}>Refresh</button>
      </header>

      {message && (
        <div className="message">
          {message}
          <button onClick={() => setMessage("")}>×</button>
        </div>
      )}

      <section className="stats">
        <div className="stat">
          <span>Total products</span>
          <strong>{products.length}</strong>
        </div>
        <div className="stat">
          <span>In shop</span>
          <strong>{inShop.length}</strong>
        </div>
        <div className="stat">
          <span>With companies</span>
          <strong>{withCompany.length}</strong>
        </div>
      </section>

      <nav className="tabs">
        {[
          ["products", "Products"],
          ["add", "Add Product"],
          ["send", "Send Products"],
          ["companies", "Companies"],
        ].map(([value, label]) => (
          <button
            key={value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>

      {loading ? (
        <p>Loading products...</p>
      ) : (
        <>
          {tab === "products" && (
            <section className="panel">
              <h2>Products</h2>
              {products.length === 0 && <p>No products added yet.</p>}

              <div className="product-list">
                {products.map((item) => {
                  const movement = currentMovement(item);

                  return (
                    <article className="product-card" key={item.id}>
                      <div>
                        <h3>{item.name}</h3>
                        <p>{item.description || "No description"}</p>
                        <p>Serial: {item.serial_number || "—"}</p>
                        <span
                          className={
                            movement ? "status sent" : "status returned"
                          }
                        >
                          {movement
                            ? `With ${movement.companies?.name || "company"}`
                            : "In shop"}
                        </span>
                      </div>

                      {movement && (
                        <button
                          className="return-button"
                          onClick={() => returnProduct(movement)}
                        >
                          Mark Returned
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {tab === "add" && (
            <section className="panel">
              <h2>Add Received Product</h2>
              <form onSubmit={addProduct}>
                <label>Product name *</label>
                <input
                  required
                  value={product.name}
                  onChange={(e) =>
                    setProduct({ ...product, name: e.target.value })
                  }
                  placeholder="Enter product name"
                />

                <label>Serial number</label>
                <input
                  value={product.serial_number}
                  onChange={(e) =>
                    setProduct({ ...product, serial_number: e.target.value })
                  }
                  placeholder="Serial number"
                />

                <label>Description</label>
                <textarea
                  value={product.description}
                  onChange={(e) =>
                    setProduct({ ...product, description: e.target.value })
                  }
                  placeholder="Product details"
                />

                <label>Product photo</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                />

                <button type="submit">Save Product</button>
              </form>
            </section>
          )}

          {tab === "send" && (
            <section className="panel">
              <h2>Send Products to Company</h2>
              <form onSubmit={sendProducts}>
                <label>Select company</label>
                <select
                  required
                  value={selectedCompany}
                  onChange={(e) => setSelectedCompany(e.target.value)}
                >
                  <option value="">Choose company</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                    </option>
                  ))}
                </select>

                <label>Select products</label>
                <div className="check-list">
                  {products
                    .filter((p) => p.status !== "sent_to_company")
                    .map((p) => (
                      <label className="check-item" key={p.id}>
                        <input
                          type="checkbox"
                          checked={selectedProducts.includes(p.id)}
                          onChange={(e) =>
                            setSelectedProducts((old) =>
                              e.target.checked
                                ? [...old, p.id]
                                : old.filter((id) => id !== p.id)
                            )
                          }
                        />
                        {p.name}
                      </label>
                    ))}
                </div>

                <button type="submit">Send Selected Products</button>
              </form>
            </section>
          )}

          {tab === "companies" && (
            <section className="panel">
              <h2>Companies</h2>
              <form onSubmit={addCompany}>
                <label>Company name</label>
                <input
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Enter company name"
                />
                <button type="submit">Add Company</button>
              </form>

              <div className="company-list">
                {companies.map((company) => (
                  <div className="company-item" key={company.id}>
                    {company.name}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
