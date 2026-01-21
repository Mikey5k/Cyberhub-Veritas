const functions = require('firebase-functions');
const admin = require('firebase-admin');
const cors = require('cors')({ origin: true });

// Initialize Firebase Admin SDK
admin.initializeApp();

// Helper: Send error response
const sendError = (res, code, message) => {
  res.status(code).json({ error: message });
};

// Function 1: Get user role by phone number (HTTP)
exports.getUserRole = functions.https.onRequest((req, res) => {
  return cors(req, res, async () => {
    const phone = req.query.phone;
    
    if (!phone) {
      return sendError(res, 400, 'Phone number is required');
    }

    try {
      // Check all role collections (Admin SDK bypasses rules)
      const [adminDoc, workerDoc, userDoc] = await Promise.all([
        admin.firestore().collection('admins').doc(phone).get(),
        admin.firestore().collection('workers').doc(phone).get(),
        admin.firestore().collection('users').doc(phone).get()
      ]);

      let role = 'guest';
      if (adminDoc.exists) role = 'admin';
      else if (workerDoc.exists) role = 'worker';
      else if (userDoc.exists) role = 'user';

      res.json({ role });
    } catch (error) {
      console.error('Error:', error);
      sendError(res, 500, 'Error checking user role');
    }
  });
});

// Function 2: Get tasks for a user/worker/admin (HTTP)
exports.getTasks = functions.https.onRequest((req, res) => {
  return cors(req, res, async () => {
    const phone = req.query.phone;
    const role = req.query.role;
    
    if (!phone || !role) {
      return sendError(res, 400, 'Phone and role are required');
    }

    try {
      const db = admin.firestore();
      let query = db.collection('tasks');
      
      // Role-based filtering (Admin SDK - no permission issues)
      if (role === 'admin') {
        // Admin sees all tasks
        query = query.orderBy('createdAt', 'desc').limit(50);
      } else if (role === 'worker') {
        // Worker sees: assigned tasks + new tasks
        query = query.where('status', '==', 'new')
                    .orderBy('createdAt', 'desc')
                    .limit(20);
      } else if (role === 'user') {
        // User sees only their tasks
        query = query.where('customerPhone', '==', phone)
                    .orderBy('createdAt', 'desc')
                    .limit(20);
      } else {
        return sendError(res, 400, 'Invalid role');
      }

      const snapshot = await query.get();
      const tasks = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      res.json({ tasks });
    } catch (error) {
      console.error('Error:', error);
      sendError(res, 500, 'Error fetching tasks');
    }
  });
});

// Function 3: Send chat message (HTTP)
exports.sendMessage = functions.https.onRequest((req, res) => {
  return cors(req, res, async () => {
    try {
      const { taskId, phone, text, senderRole } = req.body;
      
      if (!taskId || !phone || !text || !senderRole) {
        return sendError(res, 400, 'Missing required fields');
      }

      const db = admin.firestore();
      const messageRef = db.collection('tasks').doc(taskId).collection('messages').doc();
      
      await messageRef.set({
        senderPhone: phone,
        senderRole: senderRole,
        text: text,
        timestamp: admin.firestore.FieldValue.serverTimestamp(),
        read: false
      });

      res.json({ success: true, messageId: messageRef.id });
    } catch (error) {
      console.error('Error:', error);
      sendError(res, 500, 'Error sending message');
    }
  });
});

// Function 4: Verify if worker is approved (HTTP)
exports.verifyWorker = functions.https.onRequest((req, res) => {
  return cors(req, res, async () => {
    const phone = req.query.phone;
    
    if (!phone) {
      return sendError(res, 400, 'Phone number is required');
    }

    try {
      const workerDoc = await admin.firestore()
        .collection('workers')
        .doc(phone)
        .get();

      res.json({ 
        approved: workerDoc.exists,
        workerData: workerDoc.exists ? workerDoc.data() : null
      });
    } catch (error) {
      console.error('Error:', error);
      sendError(res, 500, 'Error verifying worker');
    }
  });
});