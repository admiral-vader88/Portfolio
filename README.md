# Pranav Jha | Robotics Portfolio

My personal site, covering my work in robot perception, autonomous navigation, simulation, and embedded systems. I'm an MS Robotics student at the University of Michigan.

**Live site:** https://admiral-vader88.github.io/Portfolio/

## Featured projects

| Project | What it does | Built with |
|---|---|---|
| Autonomous Surface Vehicle Perception | LiDAR and RGB-D perception for marine navigation (CURLY Lab) | LiDAR, RGB-D, camera calibration |
| [ArmLab: Block Stacking Arm](https://github.com/admiral-vader88/ArmLab-Rob550) | Finds, sorts, and stacks colored blocks with a 6-DOF arm (ROB 550, team of 4) | Inverse kinematics, OpenCV, AprilTag |
| [BotLab: Maze Explorer & Forklift](https://github.com/admiral-vader88/BotLab-Rob550) | Maps and explores a maze, then lifts and stacks crates (ROB 550, team of 4) | ROS2, SLAM, A* |
| FANUC Digital Twin | Simulates an industrial robot for virtual validation | NVIDIA Isaac Sim, ROS2 |
| Coral Reef Segmentation | Segments coral in ROV footage in real time | SegFormer, UNet, PIDNet, Jetson Nano |
| [Autonomous Firefighting Robot](https://github.com/admiral-vader88/autonomous-firefighting-robot) | Finds and extinguishes fires in simulation ([paper](https://link.springer.com/chapter/10.1007/978-3-032-19529-6_24)) | ROS Noetic, Gazebo, YOLOv8 |

The site has more projects, along with my publications, patents, and experience.

## About the animations

Each project card has its own animation, drawn live on an HTML canvas. There are no video files or animation libraries.

- **ArmLab** uses the arm's real link lengths and closed-form inverse kinematics.
- **BotLab** uses a SLAM map recorded by our team. The drive is simulated on that map with frontier exploration and A*.
- **ASV** casts LiDAR rays against a simulated channel and projects the same scene into a camera view.

Animations run only while they are on screen, follow the light or dark theme, and can be paused. Visitors who prefer reduced motion see still images until they press Play.

## Built with

Plain HTML, CSS, and JavaScript, with no framework or build step. Hosted on GitHub Pages.

| File | Purpose |
|---|---|
| `index.html` | Page content |
| `styles.css` | Layout, light and dark themes, responsive design |
| `script.js` | Navigation, theme switch, resume menu |
| `animations.js` | Project animations |

## Run it locally

```bash
git clone https://github.com/admiral-vader88/Portfolio.git
cd Portfolio
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Contact

[Email](mailto:pranavcr26@gmail.com) | [LinkedIn](https://www.linkedin.com/in/pranav-jha-273952269/) | [GitHub](https://github.com/admiral-vader88)
