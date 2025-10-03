const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const path = require("path");
const multer = require("multer");

const app = express();
app.use(cors({ origin: "*" }));
app.use(express.json());
app.use(express.static("public"));

// ✅ Make images accessible in browser
app.use("/images", express.static(path.join(__dirname, "public/images")));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// ✅ DB connection
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "Kavitha@2609",
  database: "pharmacy"
});

// ✅ User login API
app.post("/api/login", (req, res) => {
  const { email, name } = req.body;

  const sqlCheck = "SELECT * FROM users WHERE email = ?";
  db.query(sqlCheck, [email], (err, result) => {
    if (err) return res.status(500).send("DB Error");

    if (result.length > 0) {
      res.json({ message: "Login successful", user: result[0] });
    } else {
      const sqlInsert = "INSERT INTO users (email, name) VALUES (?, ?)";
      db.query(sqlInsert, [email, name], (err2, insertResult) => {
        if (err2) return res.status(500).send("DB Insert Error");

        res.json({
          message: "New user created & login successful",
          user: { id: insertResult.insertId, email, name }
        });
      });
    }
  });
});

// ✅ Multer storage for medicine images
const medicineStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "public/images"),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const uploadMedicine = multer({ storage: medicineStorage });

// ✅ Add Medicine
app.post("/api/medicines", uploadMedicine.single("img"), (req, res) => {
  const { name, price, quantity } = req.body;
  const img = req.file ? `/images/${req.file.filename}` : "/images/default-medicine.jpg";

  if (!name || !price || !quantity) {
    return res.status(400).json({ message: "Missing required fields" });
  }

  db.query(
    "INSERT INTO medicines (name, price, quantity, img) VALUES (?, ?, ?, ?)",
    [name, price, quantity, img],
    (err, results) => {
      if (err) return res.status(500).json({ message: "DB Error", error: err });
      res.json({
        message: "✅ Medicine added successfully!",
        id: results.insertId,
        img: `http://localhost:3000${img}`
      });
    }
  );
});

// ✅ Get Medicines
app.get("/api/medicines", (req, res) => {
  db.query("SELECT * FROM medicines", (err, results) => {
    if (err) return res.status(500).json({ message: "DB Error" });
    res.json(results);
  });
});

// ✅ Multer storage for prescriptions
const prescriptionStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/prescriptions/"),
  filename: (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname))
});
const uploadPrescription = multer({ storage: prescriptionStorage });

// ✅ Upload prescription (Patient)
app.post("/api/prescriptions", uploadPrescription.single("prescription"), (req, res) => {
  const { patientName } = req.body;
  if (!req.file) return res.status(400).json({ message: "No file uploaded" });

  const prescription = `/uploads/prescriptions/${req.file.filename}`;

  db.query(
    "INSERT INTO prescriptions (patient_name, prescription, status) VALUES (?, ?, 'Pending')",
    [patientName, prescription],
    (err, result) => {
      if (err) return res.status(500).json({ message: "DB Error", error: err });
      res.json({ message: "Prescription uploaded successfully!", id: result.insertId });
    }
  );
});

// ✅ Get all prescriptions
app.get("/api/prescriptions", (req, res) => {
  db.query(
    "SELECT id, patient_name, prescription, status, reason FROM prescriptions",
    (err, results) => {
      if (err) return res.status(500).json({ message: "DB Error", error: err });
      res.json(results);
    }
  );
});

// ✅ Update prescription status (Admin)
app.put("/api/prescriptions/:id", (req, res) => {
  const { id } = req.params;
  const { status, reason } = req.body;

  db.query("SELECT status FROM prescriptions WHERE id = ?", [id], (err, result) => {
    if (err) return res.status(500).send(err);
    if (result.length === 0) return res.status(404).json({ message: "Prescription not found" });

    const currentStatus = result[0].status;

    // ⛔ Rule: Once Approved, cannot be changed again
    if (currentStatus === "Approved") {
      return res.status(400).json({ message: "❌ Already approved. Cannot change status." });
    }

    if (status === "Rejected") {
      db.query(
        "UPDATE prescriptions SET status = ?, reason = ? WHERE id = ?",
        [status, reason, id],
        (err2) => {
          if (err2) return res.status(500).send(err2);
          res.json({ success: true, message: "Prescription rejected with reason" });
        }
      );
    } else if (status === "Approved") {
      db.query(
        "UPDATE prescriptions SET status = ?, reason = NULL WHERE id = ?",
        [status, id],
        (err2) => {
          if (err2) return res.status(500).send(err2);
          res.json({ success: true, message: "Prescription approved" });
        }
      );
    } else {
      res.status(400).json({ message: "Invalid status" });
    }
  });
});

// 📌 Get cart items for a patient
app.get("/api/cart/:patientName", (req, res) => {
  const { patientName } = req.params;

  const sql = `
    SELECT c.id, m.name, m.price, c.quantity 
    FROM cart c
    JOIN medicines m ON c.medicine_id = m.id
    WHERE c.patient_name = ?`;

  db.query(sql, [patientName], (err, results) => {
    if (err) return res.status(500).send(err);
    res.json(results);
  });
});

// 📌 Add item to cart
app.post("/api/cart", (req, res) => {
  const { patient_name, medicine_id, quantity } = req.body;
  db.query(
    "INSERT INTO cart (patient_name, medicine_id, quantity) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)",
    [patient_name, medicine_id, quantity],
    (err) => {
      if (err) return res.status(500).send(err);
      res.json({ success: true, message: "Item added to cart" });
    }
  );
});

// 📌 Remove item from cart
app.delete("/api/cart/:id", (req, res) => {
  const { id } = req.params;
  db.query("DELETE FROM cart WHERE id = ?", [id], (err) => {
    if (err) return res.status(500).send(err);
    res.json({ success: true, message: "Item removed from cart" });
  });
});

// 📌 Clear cart after checkout
app.delete("/api/cart/clear/:patientName", (req, res) => {
  const { patientName } = req.params;
  db.query("DELETE FROM cart WHERE patient_name = ?", [patientName], (err) => {
    if (err) return res.status(500).send(err);
    res.json({ success: true, message: "Cart cleared after checkout" });
  });
});

// 📌 Checkout & reduce stock
app.post("/api/checkout", (req, res) => {
  const { patient_name, paymentMethod } = req.body;

  db.query("SELECT * FROM cart WHERE patient_name = ?", [patient_name], (err, cartItems) => {
    if (err) return res.status(500).json({ message: "DB Error", error: err });

    if (cartItems.length === 0) {
      return res.status(400).json({ message: "Cart is empty!" });
    }

    // Reduce stock for each medicine
    cartItems.forEach(item => {
      db.query(
        "UPDATE medicines SET quantity = quantity - ? WHERE id = ? AND quantity >= ?",
        [item.quantity, item.medicine_id, item.quantity]
      );
    });

    // Clear cart
    db.query("DELETE FROM cart WHERE patient_name = ?", [patient_name], (err2) => {
      if (err2) return res.status(500).json({ message: "DB Error", error: err2 });
      res.json({ success: true, message: `Checkout successful with ${paymentMethod}` });
    });
  });
});

// ✅ Start server
app.listen(3000, () => {
  console.log("🚀 Server running on http://localhost:3000");
  console.log("✅ SQL Connected");
});
