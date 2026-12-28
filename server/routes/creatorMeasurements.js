"use strict";
const router = require("express").Router();
const db = require("../config/db");

const {valid}=require("../services/bodyMeasurements");
const fields = `measurements_cm AS cm, unit, weight_kg::float8 AS "weightKg",
  preferred_size AS size, fit, revision, updated_at AS "updatedAt"`;

// Mounted after protect + authorize("creator"). Never accept a target user ID.
router.use((req,res,next)=>{
  res.set("Cache-Control","private, no-store");
  if (!req.user?.id || req.user.role!=="creator") return res.sendStatus(403);
  next();
});
router.get("/",async(req,res)=>{
  const result = await db.query(`SELECT ${fields} FROM public.creator_measurements WHERE creator_id=$1`,[req.user.id]);
  res.json(result.rows[0] || {cm:{},unit:"cm",weightKg:null,size:null,fit:null,revision:0,updatedAt:null});
});

router.put("/",async(req,res)=>{
  if (!valid(req.body)) return res.status(400).json({message:"Check your measurements, units and fit preferences."});
  const {cm,unit,weightKg,size,fit,revision} = req.body;
  const values = [req.user.id,cm,unit,weightKg,size,fit];
  const result = revision===0
    ? await db.query(`INSERT INTO public.creator_measurements
        (creator_id,measurements_cm,unit,weight_kg,preferred_size,fit)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING ${fields}`, values)
    : await db.query(`UPDATE public.creator_measurements SET measurements_cm=$2,unit=$3,
        weight_kg=$4,preferred_size=$5,fit=$6,revision=revision+1,updated_at=now()
        WHERE creator_id=$1 AND revision=$7 RETURNING ${fields}`, [...values,revision]);
  if (!result.rowCount) return res.status(409).json({message:"Measurements changed in another tab. Reload the saved values before editing again."});
  res.json(result.rows[0]);
});

module.exports = router;
