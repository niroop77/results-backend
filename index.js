const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();
const SECRET_KEY = "mysecretkey";

const app = express();
app.use(express.json());
app.use(cors());

/* ==========================
   DATABASE CONNECTION
========================== */

const db = mysql.createPool({
  host: process.env.DBHOST,
  user: process.env.DBUSER,
  password: process.env.DBPASSWORD,
  database: process.env.DBDATABASE,
  port: process.env.DBPORT
});

/* ==========================
   STUDENTS API
========================== */

// Add Student
app.post("/students", (req, res) => {

  const { roll_no, student_name, className } = req.body;

  const sql =
    "INSERT INTO students (roll_no, student_name, class) VALUES (?, ?, ?)";

  db.query(sql, [roll_no, student_name, className], (err) => {

    if (err) return res.status(500).json({ error: err.message });

    res.json({ success: true, message: "Student added successfully" });

  });

});

// Get All Students
app.get("/students", (req, res) => {

  db.query("SELECT * FROM students", (err, data) => {

    if (err) return res.status(500).json({ error: err.message });

    res.json({ success: true, data });

  });

});

// Get Student by Roll No
app.get("/students/:roll_no", (req, res) => {

  db.query(
    "SELECT * FROM students WHERE roll_no = ?",
    [req.params.roll_no],
    (err, data) => {

      if (err) return res.status(500).json({ error: err.message });

      if (data.length === 0)
        return res.status(404).json({ message: "Student not found" });

      res.json({ success: true, data: data[0] });

    }
  );

});

/* ==========================
   SUBJECTS API
========================== */

// Add Subject
app.post("/subjects", (req, res) => {

  db.query(
    "INSERT INTO subjects (subject_name) VALUES (?)",
    [req.body.subject_name],
    (err) => {

      if (err) return res.status(500).json({ error: err.message });

      res.json({ success: true, message: "Subject added successfully" });

    }
  );

});

// Get All Subjects
app.get("/subjects", (req, res) => {

  db.query("SELECT * FROM subjects", (err, data) => {

    if (err) return res.status(500).json({ error: err.message });

    res.json({ success: true, data });

  });

});

/* ==========================
   MARKS API
========================== */

app.post("/marks", (req, res) => {

  const { roll_no, marks } = req.body;

  if (!roll_no || !marks || !Array.isArray(marks)) {
    return res.status(400).json({
      message: "roll_no and marks array required"
    });
  }

  db.query(
    "SELECT id FROM students WHERE roll_no = ?",
    [roll_no],
    (err, student) => {

      if (err) return res.status(500).json({ error: err.message });

      if (student.length === 0)
        return res.status(404).json({ message: "Student not found" });

      const student_id = student[0].id;

      const insertPromises = marks.map(item => {

        return new Promise((resolve, reject) => {

          db.query(
            "INSERT INTO marks (student_id, subject_id, marks) VALUES (?, ?, ?)",
            [student_id, item.subject_id, item.marks],
            (err, result) => {

              if (err) reject(err);
              else resolve(result);

            }
          );

        });

      });

      Promise.all(insertPromises)
        .then(() => {

          res.json({
            success: true,
            message: "All marks added successfully"
          });

        })
        .catch(err => {

          res.status(500).json({ error: err.message });

        });

    }
  );

});

// Get Subject Wise Marks
app.get("/marks/:roll_no", (req, res) => {

  const sql = `
    SELECT s.student_name,
           s.roll_no,
           sub.subject_name,
           m.marks
    FROM students s
    JOIN marks m ON s.id = m.student_id
    JOIN subjects sub ON sub.id = m.subject_id
    WHERE s.roll_no = ?
  `;

  db.query(sql, [req.params.roll_no], (err, data) => {

    if (err) return res.status(500).json({ error: err.message });

    if (data.length === 0)
      return res.status(404).json({ message: "No marks found" });

    res.json({ success: true, data });

  });

});

/* ==========================
   RESULT API
========================== */

app.get("/results/:roll_no", (req, res) => {

  const rollNo = req.params.roll_no;

  const studentQuery =
    "SELECT student_name, roll_no, class FROM students WHERE roll_no = ?";

  const marksQuery = `
    SELECT sub.subject_name, m.marks
    FROM students s
    JOIN marks m ON s.id = m.student_id
    JOIN subjects sub ON m.subject_id = sub.id
    WHERE s.roll_no = ?
    ORDER BY sub.subject_name
  `;

  db.query(studentQuery, [rollNo], (err, studentRows) => {

    if (err) return res.status(500).json({ error: err.message });

    if (studentRows.length === 0)
      return res.status(404).json({ message: "Student not found" });

    db.query(marksQuery, [rollNo], (err, marksRows) => {

      if (err) return res.status(500).json({ error: err.message });

      res.json({
        student: studentRows[0],
        subjects: marksRows
      });

    });

  });

});

/* ==========================
   USER REGISTRATION
========================== */

app.post("/register", async (req, res) => {

  const { name, phone, password } = req.body;

  const role = "user";

  try {

    const hashedPassword = await bcrypt.hash(password, 10);

    const sql =
      "INSERT INTO users (name, role, password, phone) VALUES (?, ?, ?, ?)";

    db.query(sql, [name, role, hashedPassword, phone], (err) => {

      if (err)
        return res.status(500).json({ message: err.message });

      res.json({
        success: true,
        message: "User registered successfully"
      });

    });

  } catch (err) {

    res.status(500).json(err);

  }

});

/* ==========================
   LOGIN API
========================== */

app.post("/login", (req, res) => {

  const { phone, password } = req.body;

  const sql = "SELECT * FROM users WHERE phone = ?";

  db.query(sql, [phone], async (err, data) => {

    if (err)
      return res.status(500).json({ message: err.message });

    if (data.length === 0)
      return res.json({ message: "User not found" });

    const user = data[0];

    const match = await bcrypt.compare(password, user.password);

    if (!match)
      return res.json({ message: "Invalid password" });

    const token = jwt.sign(
      { id: user.id, role: user.role },
      SECRET_KEY,
      { expiresIn: "1h" }
    );

    res.json({
      success: true,
      token,
      user: {
        name: user.name,
        role: user.role
      }
    });

  });

});

/* ==========================
   SERVER START
========================== */
const port=process.env.PORT;
app.listen(port, () => {
  console.log("Server running on port 5001");
});