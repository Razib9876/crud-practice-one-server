require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const admin = require("firebase-admin");

const app = express();
const port = process.env.PORT || 3000;

//  Middlewares
app.use(cors());
app.use(express.json());

//  Firebase Admin SDK initialization
try {
    const serviceAccountPath = path.join(__dirname, "firebase-service-account.json");
    const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, "utf8"));

    if (!admin.apps.length) {
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
        });
        console.log("✅ Firebase Admin initialized");
    }
} catch (err) {
    console.error(" Firebase Admin init failed:", err.message);
}

//  MongoDB connection
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.3frxmfw.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
    serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
    },
});

async function run() {
    try {
        await client.connect();

        const db = client.db("productsdb");
        const usersCollection = db.collection("users");
        const productsCollection = db.collection("products");

        //  ---------------- PRODUCTS ROUTES START ----------------

        //  Create a new product (POST)
        app.post("/products", async (req, res) => {
            try {
                const product = req.body;
                if (!product.name || !product.price) {
                    return res.status(400).send({ error: "Product name and price are required" });
                }
                const result = await productsCollection.insertOne(product);
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Get all products (GET)
        app.get("/products", async (req, res) => {
            try {
                const products = await productsCollection.find().toArray();
                res.send(products);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Get single product (GET by id)
        app.get("/products/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const product = await productsCollection.findOne({ _id: new ObjectId(id) });
                if (!product) return res.status(404).send({ error: "Product not found" });
                res.send(product);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Update product (PUT)
        app.put("/products/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const updatedProduct = req.body;
                const filter = { _id: new ObjectId(id) };
                const updateDoc = {
                    $set: {
                        name: updatedProduct.name,
                        price: updatedProduct.price,
                        category: updatedProduct.category,
                        description: updatedProduct.description,
                        image: updatedProduct.image,
                        updatedAt: new Date(),
                    },
                };
                const result = await productsCollection.updateOne(filter, updateDoc);
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Delete product (DELETE)
        app.delete("/products/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const result = await productsCollection.deleteOne({ _id: new ObjectId(id) });
                if (result.deletedCount === 0) {
                    return res.status(404).send({ error: "Product not found" });
                }
                res.send({ success: true, deletedCount: result.deletedCount });
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  ---------------- PRODUCTS ROUTES END ----------------

        //  Get all users
        app.get("/users", async (req, res) => {
            try {
                const result = await usersCollection.find().toArray();
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Create user
        app.post("/users", async (req, res) => {
            try {
                const userProfile = req.body;
                if (!userProfile.email) {
                    return res.status(400).send({ error: "Email is required" });
                }
                const result = await usersCollection.insertOne(userProfile);
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Get single user
        app.get("/users/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const result = await usersCollection.findOne({ _id: new ObjectId(id) });
                if (!result) return res.status(404).send({ error: "User not found" });
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        //  Update user
        app.put("/users/:id", async (req, res) => {
            try {
                const id = req.params.id;
                const updatedUser = req.body;
                const filter = { _id: new ObjectId(id) };
                const updateDoc = {
                    $set: {
                        firstName: updatedUser.firstName,
                        lastName: updatedUser.lastName,
                        email: updatedUser.email,
                        photo: updatedUser.photo,
                        lastSignInTime: updatedUser.lastSignInTime || new Date().toISOString(),
                    },
                };
                const result = await usersCollection.updateOne(filter, updateDoc);
                res.send(result);
            } catch (err) {
                res.status(500).send({ error: err.message });
            }
        });

        
        //  Delete user (MongoDB + Firebase)
        app.delete("/users/:id", async (req, res) => {
            const id = req.params.id;
            const query = { _id: new ObjectId(id) };

            try {
                const user = await usersCollection.findOne(query);
                if (!user) return res.status(404).json({ success: false, message: "User not found" });

                // MongoDB থেকে delete
                const mongoResult = await usersCollection.deleteOne(query);

                // Firebase থেকে delete (optional)
                if (user.uid) {
                    try {
                        await admin.auth().deleteUser(user.uid);
                        console.log(`✅ Firebase user deleted: ${user.uid}`);
                    } catch (fbErr) {
                        console.error(`⚠️ Firebase delete failed: ${fbErr.message}`);
                    }
                }

                //  Proper structured JSON response
                res.json({
                    success: mongoResult.deletedCount > 0,
                    deletedCount: mongoResult.deletedCount,
                });
            } catch (error) {
                console.error(" Delete error:", error);
                res.status(500).json({ success: false, message: error.message });
            }
        });


        // Patch to update users login Time
        app.patch('/users',async(req, res)=>{
            const {email, lastSignInTime}= req.body
            const filter = {email:email}
            const updatedDoc = {
                $set:{
                    lastSignInTime:lastSignInTime
                }
            }
            const result = await usersCollection.updateOne(filter, updatedDoc)
            res.send(result)
        })



        //  MongoDB Check
        await client.db("admin").command({ ping: 1 });
        console.log("✅ Connected to MongoDB successfully");
    } catch (error) {
        console.error(" MongoDB connection failed:", error);
    }
}

run().catch(console.dir);

//  Root route
app.get("/", (req, res) => {
    res.send(" Server is running successfully...");
});

app.listen(port, () => {
    console.log(` Server listening on port ${port}`);
});
