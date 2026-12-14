// Distances in metres. The camera basis comes from the Triga view samples.
struct Frame {
    eye: vec4f, // aspect
    forward: vec4f, // tan(vertical FOV / 2)
    right: vec4f, // time
    up: vec4f, // night fraction
}
@group(0) @binding(0) var<uniform> f: Frame;
@group(0) @binding(1) var depthMap: texture_depth_2d;
@group(0) @binding(2) var reflected: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;

const sun = vec3f(-0.942, 0.182, -0.282);
fn hash(p: vec2f) -> f32 {
    var a = fract(vec3f(p.xyx) * vec3f(0.1031,0.11369,0.13787));
    a += dot(a, a.yzx + 19.19);
    return fract((a.x+a.y)*a.z);
}
fn noise(p: vec2f) -> f32 {
    let i = floor(p);
    let u = smoothstep(vec2f(0),vec2f(1),fract(p));
    return mix(mix(hash(i),hash(i+vec2f(1,0)),u.x),
               mix(hash(i+vec2f(0,1)),hash(i+1.0),u.x),u.y);
}
fn atmos(ray: vec3f) -> vec3f {
    let height = max(0.0,ray.y);
    let sunset = pow(max(dot(ray,sun),0.0),5.0);
    let apricot = mix(vec3f(0.92,0.73,0.66),vec3f(1.0,0.62,0.35),sunset);
    let dusk = mix(apricot,vec3f(0.16,0.42,0.61),smoothstep(0.0,0.68,height));
    let night = mix(vec3f(0.31,0.22,0.36),vec3f(0.016,0.037,0.115),smoothstep(0.0,0.39,height));
    return mix(dusk,night,f.up.w);
}
fn sky(ray: vec3f) -> vec3f {
    let t = f.up.w;
    let h = max(0.0,ray.y);
    let p = ray.xz / (0.095+h) * vec2f(1.7,4.5) + vec2f(f.right.w*0.012,0);
    let clouds = smoothstep(0.45,0.78,0.55*noise(p)+0.31*noise(p*2.15)+0.14*noise(p*5.0));
    let light = normalize(sun-vec3f(0,t*0.34,0));
    let d = distance(ray,light);
    var col = mix(atmos(ray),mix(vec3f(1.0,0.8,0.7),vec3f(0.16,0.15,0.25),t),
                  clouds * smoothstep(0.0,0.16,h)*0.57);
    col += (1.0-t)*vec3f(1,0.73,0.38)*(0.48*exp(-d*7.0)+1.3*(1.0-smoothstep(0.022,0.024,d)));
    col += t * smoothstep(0.12,0.5,h)*0.48*step(0.9989,hash(floor(ray.xz/(h+0.001)*410.0)));
    return col;
}
fn project(world:vec3f) -> vec4f {
    let r = world - f.eye.xyz;
    let z = dot(r,f.forward.xyz);
    return vec4f(dot(r,f.right.xyz)/(f.eye.w*f.forward.w),dot(r,f.up.xyz)/f.forward.w,z-0.45,z);
}
fn shadowSpace(p:vec3f) -> vec4f {
    let q = p-vec3f(-520,0,0);
    let right = normalize(cross(sun,vec3f(0,1,0)));
    let up = normalize(cross(right,sun));
    return vec4f(dot(q,right)/1740.0,dot(q,up)/650.0,0.5-dot(q,sun)/11000.0,1);
}
fn sunlight(p:vec3f) -> f32 {
    let uv = shadowSpace(p);
    let xy = (uv.xy*vec2f(0.5,-0.5)+0.5)*vec2f(textureDimensions(depthMap));
    if (abs(uv.x)>0.997 || abs(uv.y)>0.997) { return 1.0; }
    var lit = 0.0;
    for (var i=0;i<4;i++) {
        let offset = vec2i(i%2,i/2);
        lit += select(0.0,0.25,uv.z-0.00016 <= textureLoad(depthMap,vec2i(xy-0.5)+offset,0));
    }
    return lit;
}
struct Input {
    @location(0) local: vec3f,
    @location(1) center: vec4f,
    @location(2) scale: vec4f,
    @location(3) shape: vec4f,
}
struct Vertex {
    @builtin(position) clip: vec4f,
    @location(0) world: vec3f,
    @location(1) local: vec3f,
    @location(2) @interpolate(flat) paint: vec4f,
    @location(3) @interpolate(flat) size: vec4f,
}
fn worldPoint(v: Input) -> vec3f {
    var p = v.local * v.scale.xyz;
    let taper = 1.0-(v.local.y+0.5)*v.shape.y;
    p = vec3f(p.x*taper + v.local.y*v.shape.x,p.y,p.z*taper);
    let angle = v.shape.z;
    if (v.scale.w == 9.0) {
        p.x *= 1.0-0.32*(v.local.y+0.5);
        p.x += fract((v.center.x+1460.0+angle*f.right.w*9.0)/660.0)*660.0-1460.0-v.center.x;
    } else if (v.scale.w == 6.0) {
        p.z *= 1.0-0.32*(v.local.y+0.5);
        p.z += fract((v.center.z+1800.0+angle*f.right.w*14.0)/2400.0)*2400.0-1800.0-v.center.z;
        if (abs(v.center.x+1500.0)<40.0) {
            p.x += angle*(41.0-0.66*abs(v.center.x+1500.0))*(1.0-smoothstep(42.0,110.0,abs(v.center.z+p.z+638.0)));
        }
    } else {
        p = vec3f(p.x*cos(angle)-p.z*sin(angle),p.y,p.x*sin(angle)+p.z*cos(angle));
    }
    return p+v.center.xyz;
}
@vertex fn shadowVertex(v:Input) -> @builtin(position) vec4f {
    if (v.scale.w == 6.0 || v.scale.w == 9.0) {return vec4f(2,2,2,1);}
    return shadowSpace(worldPoint(v));
}
fn model(v:Input,flip:f32) -> Vertex {
    let p = worldPoint(v);
    let rgb = u32(v.center.w);
    let tint = vec3f(f32(rgb>>16u), f32((rgb>>8u)&255u), f32(rgb&255u))/255.0;
    return Vertex(project(p*vec3f(1,flip,1)),p,v.local*v.scale.xyz,vec4f(tint,v.scale.w),vec4f(v.scale.xyz,v.shape.z));
}
@vertex fn city(v:Input) -> Vertex { return model(v,1.0); }
@vertex fn mirror(v:Input) -> Vertex {
    var out = model(v,-1.0);
    // Clip submerged geometry at y = 0 before rasterization. With the camera
    // above water, y/w increases with distance along each mirrored ray.
    // The vertical ray component per unit w is at most 1 + tan(FOV/2).
    out.clip.z = out.world.y / (1.0 + f.forward.w);
    return out;
}

// Surface attributes stay in world space for both passes, including the
// shadow lookup. The reflection sees them from below the water plane.
@fragment fn shade(v:Vertex) -> @location(0) vec4f {
    return surface(v, f.eye.xyz);
}
@fragment fn mirrorShade(v:Vertex) -> @location(0) vec4f {
    return surface(v, f.eye.xyz * vec3f(1,-1,1));
}
fn surface(v:Vertex, eye:vec3f) -> vec4f {
    let p = v.world;
    let toEye = eye-p;
    let dist = max(length(toEye), 1e-6);
    let ray = -toEye/dist;
    var n = normalize(cross(dpdy(p),dpdx(p)));
    if (dot(n,ray)>0.0) { n = -n; }
    let k = i32(v.paint.w);
    let night = f.up.w;
    let light = max(0.0,dot(n,sun));
    let shadeFactor = sunlight(p);
    let ao = mix(0.68,1.0,smoothstep(1.8,14.0,p.y));
    let skyLight = vec3f(0.55,0.63,0.74)+n.y*0.19;
    let direct = vec3f(0.75,0.49,0.24)*(light+0.12)*shadeFactor;
    let lighting = mix(skyLight+direct,vec3f(0.12,0.16,0.29)+vec3f(0.15,0.1,0.11)*light,night);
    var color = v.paint.rgb * lighting * ao;
    let side = abs(n.x)>abs(n.z);
    let uv = vec2f(select(v.local.x,v.local.z,side),v.local.y+v.size.y*0.5);
    let fw = fwidth(uv);
    if (k>=1 && k<=3 && abs(n.y)<0.5) {
        let glass = k==2;
        let style = hash(floor(v.size.xy*17.0));
        let cell = uv/select(vec2f(2.95+style*1.4,3.2+style*0.67),vec2f(2.35,3.3),glass);
        let panel = abs(fract(cell)-0.5);
        let seed = hash(floor(cell)+floor(p.xz*0.006));
        let pane = select(vec2f(0.21+style*0.15,0.31),vec2f(0.467,0.406),glass);
        let window = 1.0-smoothstep(-0.036,0.036,max(panel.x-pane.x,panel.y-pane.y));
        let fresnel = pow(max(0.0,1.0-abs(dot(ray,n))),3.0);
        let specular = reflect(ray,n);
        let reflection = atmos(specular)*(0.5+0.48*fresnel)+vec3f(0.9,0.49,0.18)*pow(max(0.0,dot(sun,specular)),28.0)*(1.0-night);
        var inside = mix(vec3f(0.09,0.14,0.21),reflection,select(0.35,0.90,glass))*(0.75+seed*0.32);
        inside += vec3f(1.0,0.68+0.2*seed,0.32+0.23*seed)*smoothstep(1.0-night*0.45,1.04-night*0.23,seed);
        let coverage = mix(window,select(0.33,0.74,glass),smoothstep(1.0,4.0,max(fw.x,fw.y)));
        color = mix(color,inside,coverage);
        if (glass) { color += vec3f(0.06,0.09,0.115)*(1.0-night); }
        if (k==3 && panel.y>0.455) { color *= 0.65; }
        if (k==1 && style>0.55 && panel.y>0.44 && fw.y<1.9) { color *= 0.7; }
        if (k==1 && uv.y<3.7 && abs(p.z+45.0)<17.0 && p.x < -780.0) {
            color = mix(color,vec3f(0.95,0.58,0.29),0.42*(1.0-step(0.45,panel.x)));
        }
    }
    if (k==4) {color *= 0.8+0.36*max(0.0,n.y);}
    if (k==5) {color = v.paint.rgb*(0.88+0.84*night);}
    if (k==9) {
        if (v.local.y>0.16 && n.y<0.5) {color = vec3f(0.07,0.1,0.15);}
        if (abs(n.x)>0.6 && abs(v.local.z)>0.42 && abs(v.local.y+0.23)<0.19) {color = select(vec3f(1,0.18,0.06),vec3f(1,0.98,0.74),n.x*v.size.w>0.0);}
    }
    if (k==6) {
        if (v.local.y>0.12 && n.y<0.5) {color = vec3f(0.07,0.1,0.15);}
        if (abs(n.z)>0.6 && abs(v.local.x)>0.42 && abs(v.local.y+0.23)<0.19) {color = select(vec3f(1,0.18,0.06),vec3f(1,0.98,0.74),n.z*v.size.w>0.0);}
    }
    if (k==7) {color += vec3f(0.66,0.61,0.53)*(0.27+night*0.57);}
    if (k==0 && p.y<2.18 && n.y>0.9) {
        let lampDistance = vec2f(abs(abs(p.x+1500.0)-37.0),fract((p.z+44.0)/12.0)*12.0-6.0);
        color += vec3f(0.26,0.131,0.048)*night*exp(-0.016*dot(lampDistance,lampDistance));
        color *= 0.95+0.05*noise(p.xz*0.23);
    }
    let fog = 1.0-exp(-dist*mix(0.00058,0.00038,night));
    return vec4f(mix(color,atmos(ray),fog),1);
}

struct Screen {
    @builtin(position) pos: vec4f,
    @location(0) ndc: vec2f,
}
@vertex fn plane(@builtin(vertex_index) i:u32) -> Screen {
    let pos = vec2f(f32((i<<1u)&2u),f32(i&2u))*2.0-1.0;
    return Screen(vec4f(pos,0.999999,1),pos);
}
fn direction(ndc:vec2f) -> vec3f {
    return normalize(f.forward.xyz+f.forward.w*(ndc.x*f.eye.w*f.right.xyz+ndc.y*f.up.xyz));
}
@fragment fn reflectedSky(v:Screen) -> @location(0) vec4f {
    return vec4f(sky(direction(v.ndc)*vec3f(1,-1,1)),1);
}
@fragment fn river(v:Screen) -> @location(0) vec4f {
    let ray = direction(v.ndc);
    if (ray.y>=-0.0001) {return vec4f(sky(ray),1);}
    let dist = -f.eye.y/ray.y;
    let p = f.eye.xyz+ray*dist;
    let clock = f.right.w;
    let uv = v.ndc*vec2f(0.5,-0.5)+0.5;
    let a = noise(p.xz*vec2f(0.28,1.7)+vec2f(clock*0.52,clock*0.24));
    let b = noise(p.xz*vec2f(0.15,0.47)-vec2f(clock*0.24,clock*0.12));
    let ripple = (a-0.5)*0.037+(b-0.5)*0.028;
    let refl = textureSampleLevel(reflected,linearSampler,uv+vec2f(ripple*0.34,ripple)*(1.0-smoothstep(180.0,1900.0,dist)*0.9),0.0).rgb;
    let base = mix(vec3f(0.085,0.265,0.295),vec3f(0.53,0.354,0.21),smoothstep(550.0,1480.0,p.x));
    let lit = base*(0.84+0.38*b)*(1.0-0.81*f.up.w);
    let spark = pow(max(0.0,dot(reflect(ray,normalize(vec3f(ripple,1,ripple*3.4))),sun)),450.0);
    var col = mix(lit,refl,0.34+0.51*pow(1.0+ray.y,2.0));
    col += vec3f(1,0.78,0.45)*spark*(1.0-f.up.w);
    return vec4f(mix(col,atmos(ray),smoothstep(1000.0,3900.0,dist)),1);
}
