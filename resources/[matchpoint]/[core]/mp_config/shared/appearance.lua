MPConfig = MPConfig or {}

MPConfig.Appearance = {
    Models = { 'mp_m_freemode_01', 'mp_f_freemode_01' },
    DefaultModel = 'mp_m_freemode_01',

    PropIds = { 0, 1, 2, 6, 7 },

    DefaultOutfits = {
        mp_m_freemode_01 = {
            components = { [3] = { 0, 0 }, [4] = { 0, 0 }, [6] = { 1, 0 }, [8] = { 15, 0 }, [11] = { 0, 0 } },
        },
        mp_f_freemode_01 = {
            components = { [3] = { 0, 0 }, [4] = { 0, 0 }, [6] = { 0, 0 }, [8] = { 14, 0 }, [11] = { 0, 0 } },
        },
    },

    Blacklist = {
        mp_m_freemode_01 = { components = {}, props = {} },
        mp_f_freemode_01 = { components = {}, props = {} },
    },

    Camera = {
        full = { offset = { 0.0, 2.6, 0.15 }, point = { 0.0, 0.0, 0.0 }, fov = 40.0 },
        face = { offset = { 0.0, 0.85, 0.65 }, point = { 0.0, 0.0, 0.62 }, fov = 35.0 },
        upper = { offset = { 0.0, 1.45, 0.35 }, point = { 0.0, 0.0, 0.3 }, fov = 40.0 },
        lower = { offset = { 0.0, 1.5, -0.4 }, point = { 0.0, 0.0, -0.45 }, fov = 40.0 },
        feet = { offset = { 0.0, 1.1, -0.75 }, point = { 0.0, 0.0, -0.9 }, fov = 38.0 },
    },

    -- Per-section showcase: when a category opens, the ped strikes a pose and the camera
    -- follows a body bone so the selected item is shown off up close.
    --   bone  = ped bone name the camera tracks (GetEntityBoneIndexByName).
    --   cam   = { side, forward, up } camera offset from the bone, in ped-local space
    --           (+forward = in front of the ped, +side = ped's left, +up = higher).
    --   point = { side, forward, up } extra offset for the look-at target (optional).
    --   fov   = camera field of view.
    --   anim  = { dict, name, flag } optional pose animation. Swap these freely to taste;
    --           if the dict fails to load the camera focus still works without a pose.
    Showcase = {
        arm = {
            bone = 'SKEL_R_Hand',
            anim = { 'cellphone@', 'cellphone_text_read_base', 49 },
            cam = { 0.30, 0.95, 0.05 },
            point = { 0.0, 0.0, 0.0 },
            fov = 32.0,
        },
        wrist = {
            bone = 'SKEL_R_Hand',
            anim = { 'cellphone@', 'cellphone_text_read_base', 49 },
            cam = { 0.16, 0.55, 0.08 },
            point = { 0.0, 0.0, 0.0 },
            fov = 24.0,
        },
        head = {
            bone = 'SKEL_Head',
            anim = nil,
            cam = { 0.0, 0.85, 0.08 },
            point = { 0.0, 0.0, 0.02 },
            fov = 26.0,
        },
        chest = {
            bone = 'SKEL_Neck_1',
            anim = nil,
            cam = { 0.0, 1.0, 0.0 },
            point = { 0.0, 0.0, -0.05 },
            fov = 32.0,
        },
        feet = {
            bone = 'SKEL_L_Foot',
            anim = nil,
            cam = { 0.20, 1.1, 0.35 },
            point = { 0.0, 0.0, 0.0 },
            fov = 34.0,
        },
    },

    Studio = {
        Model = 'mp_studio',
        Lift = 200.0,
        FloorDrop = 1.0,
        HideRadius = 12.0,
        Lights = {
            { offset = { 1.0, 2.4, 0.9 }, color = { 255, 244, 230 }, range = 6.0, intensity = 5.0 },
            { offset = { -1.7, 1.5, 0.2 }, color = { 205, 220, 255 }, range = 5.0, intensity = 2.2 },
            { offset = { 0.9, -1.9, 1.1 }, color = { 255, 255, 255 }, range = 5.0, intensity = 4.0 },
            { offset = { 0.0, 0.4, 2.3 }, color = { 255, 250, 240 }, range = 4.0, intensity = 2.0 },
        },
    },

    AllowPlayerCommand = false,
}
