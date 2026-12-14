const userModel = require('../models/user.model');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const redis = require('../db/redis');

async function registerUser(req, res) {
    try {
        const { username, email, password, fullName, role, addresses } = req.body || {};
        const { firstName, lastName } = fullName || {};

        if (!username || !email || !password || !fullName || !firstName || !lastName) {
            return res.status(400).json({
                message: 'Username, email, password, and full name are required'
            });
        }

        const isUserAlreadyExists = await userModel.findOne({
            $or: [
                { username },
                { email }
            ]
        });

        if (isUserAlreadyExists) {
            return res.status(409).json({
                message: 'User already exists'
            });
        }

        const hash = await bcrypt.hash(password, 10);

        const user = await userModel.create({
            username,
            email,
            password: hash,
            fullName: { firstName, lastName },
            ...(role && { role }),
            ...(addresses && { addresses })
        });

        const token = jwt.sign({
            id: user._id,
            username: user.username,
            email: user.email,
            role: user.role
        }, process.env.JWT_SECRET, { expiresIn: '1d' });

        res.cookie('token', token, {
            httpOnly: true,
            secure: true,
            maxAge: 24 * 60 * 60 * 1000,
        });

        return res.status(201).json({
            message: 'User registered successfully',
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                fullName: user.fullName,
                role: user.role,
                addresses: user.addresses
            }
        });
    } catch (err) {
        console.error('Error in registerUser', err);
        return res.status(500).json({
            message: 'Internal server error'
        });
    }
}




async function loginUser(req, res) {
    try {
        const { email, username, password } = req.body || {};

        if ((!email && !username) || !password) {
            return res.status(400).json({
                message: 'Email or username, and password are required'
            });
        }

        const query = [];
        if (email) query.push({ email });
        if (username) query.push({ username });

        const user = await userModel.findOne({ $or: query }).select('+password');

        if (!user) {
            return res.status(401).json({
                message: 'Invalid credentials'
            });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({
                message: 'Invalid credentials'
            });
        }

        const token = jwt.sign({
            id: user._id,
            username: user.username,
            email: user.email,
            role: user.role
        }, process.env.JWT_SECRET, { expiresIn: '1d' });

        res.cookie('token', token, {
            httpOnly: true,
            secure: true,
            maxAge: 24 * 60 * 60 * 1000,
        });

        return res.status(200).json({
            message: 'User logged in successfully',
            token,
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                fullName: user.fullName,
                role: user.role,
                addresses: user.addresses
            }
        });
    } catch (err) {
        console.error('Error in loginUser', err);
        return res.status(500).json({
            message: 'Internal server error'
        });
    }
}

async function getCurrentUser(req,res){

    return res.status(200).json({
        message:"Current user fetched successfully",
        user:req.user
    })
}


async function logoutUser(req,res){

    try{
        const token = req.cookies?.token || (req.headers.authorization && req.headers.authorization.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : null);

        if(token){
            await redis.set(`blacklist:${token}`, 'true','EX', 24*60*60);
        }
        
        res.clearCookie('token',{
            httpOnly: true,
            secure: true,
        })

        return res.status(200).json({
            message:'User logged out successfully'
        })
    }catch(err){
        console.error('Error in logoutUser',err);
        return res.status(500).json({
            message:'Internal server error'
        })
    }
    
}


async function getUserAddresses(req,res){
    try{
        return res.status(200).json({
            message:'Addresses fetched successfully',
            addresses: req.user.addresses || []
        });
    } catch(err){
        console.error('Error in getUserAddresses', err);
        return res.status(500).json({
            message:'Internal server error'
        });
        
    }
}


async function addUserAddress(req,res){
    try{
        const id = req.user.id;
        const {street, city, state, zip, pincode, country, phone, isDefault } = req.body || {};

        const user = await userModel.findOneAndUpdate({_id:id},{
            $push:{
                addresses:{
                    street,
                    city,
                    state,
                    zip,
                    pincode,
                    country,
                    phone,
                    isDefault
                }
            }
        },{new: true});

        if(!user){
            return res.status(404).json({message:"User not found"})
        }

        return res.status(201).json({
            message:"Address added successfully",
            address:user.addresses[user.addresses.length - 1],
            addresses:user.addresses
        })  
    }
    catch(err){
        console.error('Error in addUserAddress', err);
        return res.status(500).json({
            message: 'Internal server error'
        });
    }
}

async function deleteUserAddress(req, res) {
    try {
        const { addressId } = req.params;

        const addressIndex = req.user.addresses.findIndex(
            addr => addr._id.toString() === addressId
        );

        if (addressIndex === -1) {
            return res.status(404).json({
                message: 'Address not found'
            });
        }

        req.user.addresses.splice(addressIndex, 1);
        await req.user.save();

        return res.status(200).json({
            message: 'Address deleted successfully',
            addresses: req.user.addresses
        });
    } catch (err) {
        console.error('Error in deleteUserAddress', err);
        return res.status(500).json({
            message: 'Internal server error'
        });
    }
}

module.exports = {
    registerUser,
    loginUser,
    getCurrentUser,
    logoutUser,
    getUserAddresses,
    addUserAddress,
    deleteUserAddress
}