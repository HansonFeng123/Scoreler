import {useState,useEffect} from 'react';
import {studyEncouragements as sayings} from '../../../src/shared/study-encouragement.js';
export function chooseEncouragement(previous:number,random=Math.random){const n=sayings.length;if(previous<0||previous>=n)return Math.floor(random()*n);const draw=Math.floor(random()*(n-1));return draw>=previous?draw+1:draw;}
export function Encouragement({en}:{en:boolean}){const [index]=useState(()=>{const previous=sessionStorage.getItem('scoreler.encouragement');const next=chooseEncouragement(previous===null?-1:Number(previous));return next;});useEffect(()=>{sessionStorage.setItem('scoreler.encouragement',String(index));},[index]);return <p className="home-encouragement"><span aria-hidden="true">✦</span>{sayings[index][en?0:1]}</p>;}
