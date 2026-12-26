const workspaceModel = require("../models/workspace.model");

// Create or Get My Business Workspace
const createWorkspace = async (req, res) => {
    try {
        let workspace = await workspaceModel.findOne({
            owner: req.user._id,
            type: "business"
        });

        if (workspace) {
            return res.status(200).json({
                message: "My Business workspace already exists",
                workspace
            });
        }

        workspace = await workspaceModel.create({
            name: "My Business",
            owner: req.user._id,
            type: "business"
        });

        return res.status(201).json({
            message: "My Business workspace created successfully",
            workspace
        });

    } catch (error) {
        console.error("Create Workspace Error:", error);
        return res.status(500).json({
            message: "Unable to create workspace. Please try again."
        });
    }
};


// Get My Business Workspace
const getMyWorkspaces = async (req, res) => {
    try {
        const workspace = await workspaceModel.findOne({
            owner: req.user._id,
            type: "business"
        });

        return res.status(200).json({
            message: "Workspace fetched successfully",
            workspace
        });

    } catch (error) {
        console.error("Get Workspace Error:", error);
        return res.status(500).json({
            message: "Unable to load workspace. Please try again."
        });
    }
};

module.exports = {
    createWorkspace,
    getMyWorkspaces
};
